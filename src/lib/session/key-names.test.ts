import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanKeyNames, createKeyNamesAdapter } from "./key-names";
import type { NanoGenerateRequest } from "./nano";

afterEach(() => {
  vi.useRealTimers();
});

function nanoReturning(answer: string | (() => Promise<string>)) {
  const calls: NanoGenerateRequest[] = [];
  return {
    calls,
    nano: {
      generate: async (request: NanoGenerateRequest) => {
        calls.push(request);
        return typeof answer === "string" ? answer : answer();
      },
    },
  };
}

describe("key names", () => {
  it("cleans, de-duplicates and caps the model's names", () => {
    expect(
      cleanKeyNames(["  lesson   4 ", "Lesson 4", "course page", "a", "b", "c", "d", "e"]),
    ).toEqual(["lesson 4", "course page", "a", "b", "c"]);
  });

  it("prepares names after a pause and reports them with their goal", async () => {
    vi.useFakeTimers();
    const { nano, calls } = nanoReturning('{"keyNames":["lesson 4","course page"]}');
    const prepared = vi.fn();
    const adapter = createKeyNamesAdapter({ nano, onPrepared: prepared, debounceMs: 600 });

    adapter.prepare("finish lesson 4");
    await vi.advanceTimersByTimeAsync(300);
    adapter.prepare("finish lesson 5");
    await vi.advanceTimersByTimeAsync(599);
    expect(calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.prompt).toContain("<goal>finish lesson 5</goal>");
    expect(prepared).toHaveBeenCalledWith("finish lesson 5", ["lesson 4", "course page"]);
  });

  it("cancels a debounce when asked for a result now", async () => {
    vi.useFakeTimers();
    const { nano, calls } = nanoReturning('{"keyNames":["one"]}');
    const adapter = createKeyNamesAdapter({ nano, debounceMs: 600 });

    adapter.prepare("first");
    await expect(adapter.prepareNow("second")).resolves.toEqual(["one"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.prompt).toContain("<goal>second</goal>");
  });

  it("does not report a stale answer", async () => {
    vi.useFakeTimers();
    let answer: (value: string) => void = () => undefined;
    const first = new Promise<string>((resolve) => {
      answer = resolve;
    });
    const responses = [first, Promise.resolve('{"keyNames":["second"]}')];
    let index = 0;
    const nano = {
      generate: async () => responses[index++] ?? "",
    };
    const prepared = vi.fn();
    const adapter = createKeyNamesAdapter({ nano, onPrepared: prepared, debounceMs: 0 });

    adapter.prepare("first");
    await vi.advanceTimersByTimeAsync(0);
    adapter.prepare("second");
    answer('{"keyNames":["stale"]}');
    await vi.advanceTimersByTimeAsync(0);

    expect(prepared).toHaveBeenCalledTimes(1);
    expect(prepared).toHaveBeenCalledWith("second", ["second"]);
  });

  it("treats a malformed or failed answer as no names", async () => {
    const prepared = vi.fn();
    const invalid = createKeyNamesAdapter({
      nano: nanoReturning("not json").nano,
      onPrepared: prepared,
    });
    await expect(invalid.prepareNow("goal")).resolves.toEqual([]);

    const broken = createKeyNamesAdapter({
      nano: { generate: async () => Promise.reject(new Error("offline")) },
      onPrepared: prepared,
    });
    await expect(broken.prepareNow("goal")).resolves.toEqual([]);
    expect(prepared).not.toHaveBeenCalled();
  });
});
