import { type CloudAi, CloudAiError, retryAfterMsOf } from "./types";

/**
 * Local development only (TECH-STACK 7.5): the cloud calls go to an
 * `opencode serve` on this machine instead of Firebase AI Logic, so trying
 * the cloud reader by hand does not spend the Firebase project's quota. Start
 * it with `pnpm dev:cloud-ai` and set `VITE_CLOUD_AI=opencode` in `.env.local`.
 *
 * It uses OpenCode's stateless generate endpoint: one prompt in, one text
 * out, no session, agent or tools. The endpoint has no system prompt and no
 * enforced schema, so the reply may come wrapped in a code fence; every
 * caller already parses replies tolerantly.
 *
 * This file must never reach a build. `index.ts` imports it only inside an
 * `import.meta.env.DEV` branch, which a production build removes, and
 * `pnpm check:dist` fails if the name appears in `dist/client`.
 */
const DEFAULT_URL = "http://127.0.0.1:4096";
/** `scripts/dev-cloud-ai.mjs` starts the server with this; it is not a secret. */
const DEFAULT_PASSWORD = "dakoro-local";
/** `opencode/gemini-3.5-flash-lite`, as the endpoint wants it. */
const MODEL = { providerID: "opencode", id: "gemini-3.5-flash-lite" } as const;
const TIMEOUT_MS = 60_000;

type DevEnv = Readonly<Record<string, string | undefined>>;

export function createOpenCodeCloudAi(
  baseUrl: string = DEFAULT_URL,
  password: string = DEFAULT_PASSWORD,
): CloudAi {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/api/experimental/generate/text`;
  const authorization = `Basic ${btoa(`opencode:${password}`)}`;
  return {
    async generate(request) {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: { authorization, "content-type": "application/json" },
          body: JSON.stringify({ prompt: request.prompt, model: MODEL }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        throw new CloudAiError(
          `OpenCode is not answering at ${baseUrl}. Start it with pnpm dev:cloud-ai. (${String(error)})`,
        );
      }
      const body = await response.text();
      if (!response.ok) {
        throw new CloudAiError(`OpenCode answered ${response.status}: ${body.slice(0, 200)}`, {
          status: response.status,
          retryAfterMs: retryAfterMsOf(body),
        });
      }
      try {
        const text = (JSON.parse(body) as { data?: { text?: unknown } }).data?.text;
        if (typeof text === "string") return text;
      } catch {
        // Falls through to the error below.
      }
      throw new CloudAiError("OpenCode's reply had no text.");
    },
  };
}

/** The dev provider this dev server was started with, or null for Firebase. */
export function devCloudAi(devEnv: DevEnv): CloudAi | null {
  if (devEnv.VITE_CLOUD_AI !== "opencode") return null;
  return createOpenCodeCloudAi(
    devEnv.VITE_OPENCODE_URL || DEFAULT_URL,
    devEnv.VITE_OPENCODE_PASSWORD || DEFAULT_PASSWORD,
  );
}
