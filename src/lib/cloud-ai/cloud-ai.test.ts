import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenCodeCloudAi, devCloudAi } from "./opencode.dev";
import { CloudAiError, isQuotaError, retryAfterMsOf, statusOf, toCloudAiError } from "./types";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cloud errors", () => {
  it("finds the quota status and the server's retry delay", () => {
    const quota = new Error(
      "[429 ] Quota exceeded for metric generate_content_free_tier_requests, limit: 15. Please retry in 37.5s.",
    );
    expect(statusOf(quota)).toBe(429);
    expect(retryAfterMsOf(quota)).toBe(37_500);
    expect(retryAfterMsOf(new Error('"retryDelay": "12s"'))).toBe(12_000);
    expect(statusOf({ customErrorData: { status: 503 } })).toBe(503);
    expect(statusOf(new Error("RESOURCE_EXHAUSTED"))).toBe(429);
    expect(statusOf(new Error("offline"))).toBeUndefined();
    expect(retryAfterMsOf(new Error("offline"))).toBeUndefined();
  });

  it("wraps anything thrown, keeping what it says", () => {
    const error = toCloudAiError(new Error("429 Too Many Requests, retry in 5s"));
    expect(error).toBeInstanceOf(CloudAiError);
    expect(error).toMatchObject({ status: 429, retryAfterMs: 5_000 });
    expect(toCloudAiError(error)).toBe(error);
  });
});

describe("the local development provider", () => {
  it("is only chosen when the dev server asks for it", () => {
    expect(devCloudAi({})).toBeNull();
    expect(devCloudAi({ VITE_CLOUD_AI: "firebase" })).toBeNull();
    expect(devCloudAi({ VITE_CLOUD_AI: "opencode" })).not.toBeNull();
  });

  it("sends one stateless text generation and returns its text", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: { text: '```json\n{"verdict":"on-task"}\n```' } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const cloud = createOpenCodeCloudAi("http://127.0.0.1:4096/");

    await expect(cloud.generate({ schema: "frame", prompt: "the prompt" })).resolves.toContain(
      "on-task",
    );

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:4096/api/experimental/generate/text");
    expect(new Headers(init.headers).get("authorization")).toBe(
      `Basic ${btoa("opencode:dakoro-local")}`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      prompt: "the prompt",
      model: { providerID: "opencode", id: "gemini-3.5-flash-lite" },
    });
  });

  it("turns a refusal, a dead server and an empty reply into cloud errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Too many, retry in 9s", { status: 429 })),
    );
    await expect(
      createOpenCodeCloudAi().generate({ schema: "judge", prompt: "p" }),
    ).rejects.toMatchObject({ name: "CloudAiError", status: 429, retryAfterMs: 9_000 });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))),
    );
    await expect(
      createOpenCodeCloudAi().generate({ schema: "judge", prompt: "p" }),
    ).rejects.toThrow(/pnpm dev:cloud-ai/);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}")),
    );
    await expect(
      createOpenCodeCloudAi().generate({ schema: "judge", prompt: "p" }),
    ).rejects.toThrow(/no text/);
  });
});

describe("isQuotaError", () => {
  it("recognises Firebase AI Logic's rate limit and quota errors", () => {
    // The SDK's fetch error: a status in customErrorData and Google's message.
    const sdk = Object.assign(
      new Error(
        "AI: Error fetching from https://firebasevertexai.googleapis.com/…: [429 ] Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20",
      ),
      { code: "AI/fetch-error", customErrorData: { status: 429, statusText: "" } },
    );
    expect(isQuotaError(sdk)).toBe(true);
    expect(isQuotaError(toCloudAiError(sdk))).toBe(true);
    expect(isQuotaError(new Error("RESOURCE_EXHAUSTED: You exceeded your current quota"))).toBe(
      true,
    );
    expect(isQuotaError(new Error("Resource exhausted, please try again later"))).toBe(true);
    expect(isQuotaError(new Error("Rate limit reached for this model"))).toBe(true);
    expect(isQuotaError({ status: 429 })).toBe(true);
  });

  it("recognises the local development provider's refusals", () => {
    expect(
      isQuotaError(new CloudAiError("OpenCode answered 429: Too many requests", { status: 429 })),
    ).toBe(true);
  });

  it("is false for ordinary failures: offline is not a quota problem", () => {
    expect(isQuotaError(new TypeError("Failed to fetch"))).toBe(false);
    expect(isQuotaError(new DOMException("The operation timed out.", "TimeoutError"))).toBe(false);
    expect(
      isQuotaError(
        new CloudAiError("OpenCode answered 402: Insufficient balance", { status: 402 }),
      ),
    ).toBe(false);
    expect(isQuotaError(new CloudAiError("Service unavailable", { status: 503 }))).toBe(false);
    expect(isQuotaError(new Error("App Check token is invalid"))).toBe(false);
    expect(
      isQuotaError(new CloudAiError("OpenCode is not answering at http://127.0.0.1:4096.")),
    ).toBe(false);
    expect(isQuotaError(undefined)).toBe(false);
  });

  it("trusts a status the provider reported over words in the message", () => {
    // A 500 whose text mentions a quota is still not the limit.
    expect(
      isQuotaError(new CloudAiError("Internal error while checking quota", { status: 500 })),
    ).toBe(false);
  });
});
