import type { GenerativeModel } from "firebase/ai";
import { abortReason, throwIfAborted } from "~/lib/device/abort";
import { NANO_CREATE_OPTIONS, type NanoAvailability } from "~/lib/device/prompt-api";

/**
 * Gemini Nano through Firebase AI Logic, always in `ONLY_ON_DEVICE` mode
 * (TECH-STACK 7.1). This is the only inference path for on-device work: the
 * Prompt API is used for onboarding's availability and download only.
 *
 * Every call checks `LanguageModel.availability()` immediately before it runs,
 * and all calls share one queue. AI Logic creates and destroys a session per
 * call, so two calls at once would kill each other; serialising is mandatory.
 */

export type NanoSchemaName = "frame" | "key-names" | "buddy" | "judge";

export interface NanoImage {
  readonly mimeType: "image/jpeg";
  readonly data: string;
}

export interface NanoGenerateRequest {
  readonly schema: NanoSchemaName;
  readonly prompt: string;
  readonly image?: NanoImage;
  readonly signal?: AbortSignal;
}

export interface NanoBackendModel {
  generate(request: NanoGenerateRequest): Promise<string>;
  /**
   * Yields only the new text of each chunk, in order. Chrome's on-device
   * streaming reports the answer so far on every chunk, so the backend turns
   * those cumulative chunks into deltas. Optional because a test backend can
   * answer whole; the client then yields that answer as one chunk.
   */
  stream?(request: NanoGenerateRequest): AsyncIterable<string>;
}

export interface NanoBackend {
  availability(): Promise<NanoAvailability>;
  /** Loads the model into memory; may download when onboarding missed it. */
  initialize(): Promise<void>;
  model(schema: NanoSchemaName): NanoBackendModel;
}

export interface NanoClient {
  availability(): Promise<NanoAvailability>;
  generate(request: NanoGenerateRequest): Promise<string>;
  /** The same call, streamed: yields the reply's new text as it arrives. */
  stream(request: NanoGenerateRequest): AsyncIterable<string>;
  ensureLoaded(): Promise<void>;
  reload(): Promise<boolean>;
}

/** The model is not present and fully ready; a call must not run. */
export class NanoUnavailableError extends Error {
  constructor(availability: NanoAvailability) {
    super(`Gemini Nano is not available on this device (${availability}).`);
    this.name = "NanoUnavailableError";
  }
}

/** The SDK's only answer to "can this run on the device?" that is safe here. */
export const NANO_READY: NanoAvailability = "available";

/** The warm-up prompt after `initializeDeviceModel()` (TECH-STACK 7.1, 14). */
export const NANO_WARM_UP_PROMPT = "Reply with the single word OK.";

/** JSON Schema for one frame reading, used as the on-device response constraint. */
export const FRAME_READING_CONSTRAINT = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["on-task", "off-task", "unsure"] },
    note: { type: "string" },
  },
  required: ["verdict"],
  additionalProperties: false,
} as const;

export const KEY_NAMES_CONSTRAINT = {
  type: "object",
  properties: {
    keyNames: {
      type: "array",
      items: { type: "string", maxLength: 40 },
      minItems: 1,
      maxItems: 5,
    },
  },
  required: ["keyNames"],
  additionalProperties: false,
} as const;

/** The end judge's answer, for when Nano stands in for the cloud (PRD 9.7). */
export const JUDGE_CONSTRAINT = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["done", "not-done", "unclear"] },
    summary: { type: "string" },
  },
  required: ["verdict", "summary"],
  additionalProperties: false,
} as const;

const SCHEMA_CONSTRAINTS: Partial<Record<NanoSchemaName, object>> = {
  frame: FRAME_READING_CONSTRAINT,
  "key-names": KEY_NAMES_CONSTRAINT,
  judge: JUDGE_CONSTRAINT,
};

/**
 * The exact session options every Nano call and the onboarding download use.
 * Kept separate from `NANO_CREATE_OPTIONS` only because Firebase's types ask
 * for mutable arrays; a test asserts the two are equal.
 */
export function nanoSessionOptions() {
  return {
    expectedInputs: [{ type: "text" as const, languages: ["en"] }, { type: "image" as const }],
    expectedOutputs: [{ type: "text" as const, languages: ["en"] }],
  };
}

interface LanguageModelLike {
  availability(options: typeof NANO_CREATE_OPTIONS): Promise<NanoAvailability>;
}

function languageModel(): LanguageModelLike | undefined {
  const candidate = (globalThis as { LanguageModel?: Partial<LanguageModelLike> }).LanguageModel;
  if (typeof candidate?.availability !== "function") return undefined;
  return candidate as LanguageModelLike;
}

/**
 * The real backend. The AI Logic SDK is imported on first use, so signing in
 * and onboarding never download it (TECH-STACK 6).
 */
export async function createFirebaseNanoBackend(): Promise<NanoBackend> {
  const [{ getGenerativeModel, InferenceMode }, { getFirebaseAI }] = await Promise.all([
    import("firebase/ai"),
    import("~/lib/firebase"),
  ]);
  const ai = await getFirebaseAI();
  const models = new Map<NanoSchemaName, Promise<GenerativeModel>>();

  function modelFor(schema: NanoSchemaName): Promise<GenerativeModel> {
    const existing = models.get(schema);
    if (existing) return existing;

    const constraint = SCHEMA_CONSTRAINTS[schema];
    const created = Promise.resolve(
      getGenerativeModel(ai, {
        mode: InferenceMode.ONLY_ON_DEVICE,
        onDeviceParams: {
          createOptions: nanoSessionOptions(),
          ...(constraint ? { promptOptions: { responseConstraint: constraint } } : {}),
        },
      }),
    );
    models.set(schema, created);
    return created;
  }

  return {
    async availability() {
      const model = languageModel();
      if (!model) return "unavailable";
      try {
        return await model.availability(NANO_CREATE_OPTIONS);
      } catch {
        // A throwing availability call is a policy or detached-document
        // failure, not a model to run a privacy-sensitive call on.
        return "unavailable";
      }
    },

    async initialize() {
      await (await modelFor("buddy")).initializeDeviceModel();
    },

    model(schema) {
      function partsFor(request: NanoGenerateRequest) {
        return request.image
          ? [
              request.prompt,
              {
                type: "inlineData" as const,
                inlineData: { mimeType: request.image.mimeType, data: request.image.data },
              },
            ]
          : request.prompt;
      }

      return {
        async generate(request) {
          const model = await modelFor(schema);
          const result = await model.generateContent(partsFor(request));
          return result.response.text();
        },

        async *stream(request) {
          const model = await modelFor(schema);
          const result = await model.generateContentStream(partsFor(request));
          // The SDK tees the stream and aggregates it into `response`. Nobody
          // waits for that here; without a handler a cancelled read would
          // surface as an unhandled rejection.
          void result.response.catch(() => undefined);
          let seen = "";
          try {
            for await (const chunk of result.stream) {
              const text = chunk.text();
              // On-device chunks carry the answer so far; a cloud-style
              // backend would send just the new text. Both reach us as deltas.
              const cumulative = text.startsWith(seen);
              const delta = cumulative ? text.slice(seen.length) : text;
              seen = cumulative ? text : seen + text;
              if (delta.length > 0) yield delta;
            }
          } finally {
            // Stop pulling as soon as the consumer is done (End or unmount).
            await result.stream.return(undefined).catch(() => undefined);
          }
        },
      };
    },
  };
}

/**
 * Builds the queued Nano client. The backend is injectable so tests, UI dev
 * and Playwright never touch a real model.
 */
export function createNanoClient(options: { backend?: NanoBackend } = {}): NanoClient {
  let backendPromise: Promise<NanoBackend> | null = options.backend
    ? Promise.resolve(options.backend)
    : null;
  let loaded = false;
  let loading: Promise<void> | null = null;
  let queueTail: Promise<void> = Promise.resolve();

  function backend(): Promise<NanoBackend> {
    if (options.backend) return Promise.resolve(options.backend);
    backendPromise ??= createFirebaseNanoBackend().catch((error: unknown) => {
      backendPromise = null;
      throw error;
    });
    return backendPromise;
  }

  /**
   * One call at a time, in order, for whole and streamed calls alike. A
   * stream holds its turn until its consumer stops reading (the final chunk,
   * End or unmount), so the next call cannot destroy the session mid-answer.
   */
  function acquire(): Promise<() => void> {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const turn = queueTail.then(() => release);
    queueTail = queueTail.then(() => gate);
    return turn;
  }

  /** One call at a time, in order. A failed call never poisons the queue. */
  async function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const release = await acquire();
    try {
      return await task();
    } finally {
      release();
    }
  }

  async function warmUp(instance: NanoBackend): Promise<void> {
    const text = await instance.model("buddy").generate({
      schema: "buddy",
      prompt: NANO_WARM_UP_PROMPT,
    });
    if (text.trim().length === 0) throw new Error("Gemini Nano returned an empty warm-up reply.");
  }

  async function warmUpGated(instance: NanoBackend): Promise<void> {
    // The warm-up is a model call too, so it gets its own gate right before.
    const availability = await instance.availability();
    if (availability !== NANO_READY) throw new NanoUnavailableError(availability);
    await warmUp(instance);
  }

  async function load(forceInitialize: boolean): Promise<void> {
    await enqueue(async () => {
      const instance = await backend();
      // The gate comes first: `initializeDeviceModel()` starts or awaits a
      // multi-GB download when the model is downloadable or downloading.
      const readiness = await instance.availability();
      if (readiness !== NANO_READY) throw new NanoUnavailableError(readiness);
      if (forceInitialize || !loaded) {
        await instance.initialize();
        loaded = true;
      }
      await warmUpGated(instance);
    });
  }

  return {
    async availability() {
      return (await backend()).availability();
    },

    generate(request) {
      return enqueue(async () => {
        if (request.signal?.aborted) throw abortReason(request.signal);
        const instance = await backend();
        const availability = await instance.availability();
        if (availability !== NANO_READY) throw new NanoUnavailableError(availability);
        let text: string;
        try {
          text = await instance.model(request.schema).generate(request);
        } catch (error) {
          // Any failure is only trusted after re-checking the model: a model
          // that went away mid-call must reach the reload path, whatever
          // message the SDK used.
          const after = await instance.availability().catch(() => "unavailable" as const);
          if (after !== NANO_READY) throw new NanoUnavailableError(after);
          throw error;
        }
        if (request.signal?.aborted) throw abortReason(request.signal);
        return text;
      });
    },

    async *stream(request) {
      const release = await acquire();
      const signal = request.signal;
      let onAbort: (() => void) | null = null;
      // Rejects the moment the consumer abandons the reply, even while the
      // backend is slow between chunks. Waiting for the next chunk would
      // keep the one-at-a-time queue blocked for a reader that is gone.
      const abandoned = new Promise<never>((_, reject) => {
        if (!signal) return;
        onAbort = () => reject(abortReason(signal));
        signal.addEventListener("abort", onAbort, { once: true });
      });
      // The stream can finish before the signal ever aborts; that later
      // rejection still needs a handler or it is unhandled.
      void abandoned.catch(() => undefined);
      try {
        throwIfAborted(signal);
        const instance = await backend();
        // The same gate as every other call, immediately before this one.
        const availability = await instance.availability();
        if (availability !== NANO_READY) throw new NanoUnavailableError(availability);
        const model = instance.model(request.schema);
        try {
          if (model.stream) {
            const deltas = model.stream(request)[Symbol.asyncIterator]();
            try {
              for (;;) {
                const next = await Promise.race([deltas.next(), abandoned]);
                if (next.done) break;
                throwIfAborted(signal);
                if (next.value.length > 0) yield next.value;
              }
            } finally {
              // Stop pulling as soon as the consumer is gone. A backend that
              // is mid-chunk queues this after its pending read; the queue
              // above is already free, which is what End and unmount need.
              const stop = deltas.return?.(undefined);
              void stop?.catch(() => undefined);
            }
          } else {
            // A backend without streaming (tests, older adapters) answers
            // whole; one chunk is the same text in the same order.
            const text = await Promise.race([model.generate(request), abandoned]);
            throwIfAborted(signal);
            if (text.length > 0) yield text;
          }
        } catch (error) {
          if (signal?.aborted) throw abortReason(signal);
          const after = await instance.availability().catch(() => "unavailable" as const);
          if (after !== NANO_READY) throw new NanoUnavailableError(after);
          throw error;
        }
        throwIfAborted(signal);
      } finally {
        if (onAbort) signal?.removeEventListener("abort", onAbort);
        // A consumer that stops early (End, unmount) hands the queue on.
        release();
      }
    },

    ensureLoaded() {
      // Every setup entry warms Nano again: Chrome can unload it on its own,
      // and a warm-up on a loaded model costs about 0.25 s (TECH-STACK 7.1).
      loading ??= load(false).finally(() => {
        loading = null;
      });
      return loading;
    },

    async reload() {
      loaded = false;
      try {
        await load(true);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** The user-visible reason a read failed because the model went away. */
export function modelLostReason(error: unknown): string | null {
  if (error instanceof NanoUnavailableError) return error.message;
  // The text reader of a device without Gemini Nano (src/lib/ocr/engine.ts);
  // matched by name so this file does not import the reader.
  if (error instanceof Error && error.name === "OcrUnavailableError") return error.message;
  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : undefined;
  if (message === undefined) return null;
  return /on-device|gemini nano|language ?model|model is not available/i.test(message)
    ? message
    : null;
}
