import { describe, expect, it, vi } from "vitest";
import { createFakePersistence, createFakeScreenCapture } from "#test/session-fakes";
import { CloudAiError } from "~/lib/cloud-ai";
import { createCloudLimitStore } from "./cloud-limit";
import { createSessionDeps } from "./create-session-deps";

const CONFIG = {
  changeCheckIntervalMs: 1000,
  stillFrameIntervalSeconds: 30,
  changeThresholdPercent: 2,
};

async function settle(times = 30): Promise<void> {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

describe("the cloud limit store", () => {
  it("tells its listeners, once per change", () => {
    const store = createCloudLimitStore();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    expect(store.get()).toBeNull();
    store.report("judge");
    store.report("judge");
    expect(store.get()).toBe("judge");
    expect(listener).toHaveBeenCalledOnce();
    store.clear();
    expect(store.get()).toBeNull();
    stop();
    store.report("watching");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("keeps the reason that ended the session over a later judge refusal", () => {
    const store = createCloudLimitStore();
    store.report("watching");
    store.report("judge");
    expect(store.get()).toBe("watching");
  });
});

describe("a session at the cloud's limit", () => {
  function cloudSession(generate: () => Promise<string>) {
    const capture = createFakeScreenCapture();
    const events: { type: string }[] = [];
    const environment = createSessionDeps({
      config: CONFIG,
      persistence: createFakePersistence(),
      reader: "cloud",
      ocr: {
        load: async () => undefined,
        unload: () => undefined,
        isLoaded: () => true,
        read: async () => ({
          items: [
            {
              text: "Trending videos",
              score: 0.9,
              poly: [
                [0, 0],
                [200, 20],
              ],
            },
          ],
          width: 1536,
          height: 960,
          provider: "wasm",
        }),
      },
      cloud: async () => ({ generate }),
      screen: capture,
    });
    return { capture, events, environment };
  }

  const frame = () => ({
    data: "",
    mimeType: "image/jpeg" as const,
    width: 1536,
    height: 960,
    changed: true,
    at: 0,
    bitmap: { width: 1536, height: 960, close: vi.fn() } as unknown as ImageBitmap,
  });

  it("a refused frame reading stops the watching, reports why and tells the machine once", async () => {
    const { capture, events, environment } = cloudSession(async () => {
      throw new CloudAiError("Quota exceeded", { status: 429 });
    });
    await environment.share.request();
    environment.screen.watch((event) => events.push(event), { goal: "g", keyNames: [] });
    capture.emitFrame(frame());
    await vi.waitFor(() => expect(events.length).toBeGreaterThan(0), { timeout: 5000 });
    capture.emitFrame(frame());
    await settle();

    expect(events).toEqual([{ type: "CLOUD_LIMIT" }]);
    expect(environment.cloudLimit.get()).toBe("watching");
    environment.dispose();
  });

  it("an ordinary failure is unsure, as before: no limit, no end", async () => {
    const { capture, events, environment } = cloudSession(async () => {
      throw new TypeError("Failed to fetch");
    });
    await environment.share.request();
    environment.screen.watch((event) => events.push(event), { goal: "g", keyNames: [] });
    capture.emitFrame(frame());
    await vi.waitFor(() => expect(events.length).toBeGreaterThan(0), { timeout: 5000 });

    expect(events).toEqual([{ type: "FRAME_READ", verdict: "unsure", changed: true }]);
    expect(environment.cloudLimit.get()).toBeNull();
    environment.dispose();
  });
});
