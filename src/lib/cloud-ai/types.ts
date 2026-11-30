/**
 * The one seam every cloud model call goes through (TECH-STACK 7.5).
 *
 * A request is text and nothing else. There is no field an image, a frame or
 * a file could travel in, so no caller can send one by mistake: that is the
 * privacy guard for the cloud route (PRD 8.2), and it holds for every
 * provider behind the seam.
 */

/** What the reply must look like; the provider enforces it where it can. */
export type CloudSchemaName = "frame" | "key-names" | "judge";

export interface CloudTextRequest {
  readonly schema: CloudSchemaName;
  readonly prompt: string;
}

export interface CloudAi {
  /** One stateless generation. Resolves with the reply's text. */
  generate(request: CloudTextRequest): Promise<string>;
}

/**
 * A cloud call that did not produce a reply. `status` is the HTTP status when
 * the provider reported one (429 is the quota), and `retryAfterMs` is the
 * wait the server asked for, when it named one.
 */
export class CloudAiError extends Error {
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;

  constructor(message: string, options: { status?: number; retryAfterMs?: number } = {}) {
    super(message);
    this.name = "CloudAiError";
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "";
}

/** The HTTP status inside an SDK or fetch error, when there is one. */
export function statusOf(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null) {
    const candidate = error as { status?: unknown; customErrorData?: { status?: unknown } };
    if (typeof candidate.customErrorData?.status === "number") {
      return candidate.customErrorData.status;
    }
    if (typeof candidate.status === "number") return candidate.status;
  }
  const match = /\b(429|4\d\d|5\d\d)\b/.exec(messageOf(error));
  if (match?.[1]) return Number(match[1]);
  return /quota|rate limit|resource[ _]exhausted/i.test(messageOf(error)) ? 429 : undefined;
}

/**
 * The wait a quota error names, in milliseconds. Google's errors say
 * "Please retry in 37.5s" and carry `"retryDelay": "37s"`.
 */
export function retryAfterMsOf(error: unknown): number | undefined {
  const text = messageOf(error);
  const match =
    /retry in\s+([\d.]+)\s*s/i.exec(text) ?? /"?retryDelay"?\s*[:=]\s*"?([\d.]+)s/i.exec(text);
  if (!match?.[1]) return undefined;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : undefined;
}

/**
 * Whether a failed cloud call hit the provider's rate limit or quota (PRD
 * 9.6, 9.7): HTTP 429, Google's `RESOURCE_EXHAUSTED`, or an error that says
 * quota or rate limit in words. Firebase AI Logic and the local development
 * provider both end up here, because both throw `CloudAiError`.
 *
 * An ordinary network failure is not one: being offline, a timeout or a 5xx
 * keep the handling they had. Only a limit gets the "free limit" explanation.
 */
export function isQuotaError(error: unknown): boolean {
  if (error instanceof CloudAiError && error.status !== undefined) return error.status === 429;
  if (statusOf(error) === 429) return true;
  return /resource[ _]exhausted|quota|rate[ -]?limit|too many requests/i.test(messageOf(error));
}

/** Any thrown value as a `CloudAiError`, keeping what it says about the quota. */
export function toCloudAiError(error: unknown): CloudAiError {
  if (error instanceof CloudAiError) return error;
  return new CloudAiError(messageOf(error) || "The cloud model call failed.", {
    status: statusOf(error),
    retryAfterMs: retryAfterMsOf(error),
  });
}
