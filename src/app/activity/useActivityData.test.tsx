import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createProgressApi } from "~/lib/progress/api";
import { createFakeProgressStore } from "~/lib/progress/fakes";
import { at, makeSession } from "~/lib/progress/test-support";
import { useActivityData } from "./useActivityData";

function apiWith(overrides = {}) {
  const store = createFakeProgressStore({ timeZone: "UTC", ...overrides });
  const api = createProgressApi({ store, now: () => store.clock.now, minSessionMinutes: 10 });
  return { store, api };
}

describe("the activity data", () => {
  it("loads a page, the check-ins and every session, then adds earlier entries", async () => {
    const { store, api } = apiWith();
    store.setNow(at(2026, 11, 29, 8, 0));
    const sessions = Array.from({ length: 45 }, (_, index) =>
      makeSession(at(2026, 11, 29, 8, 0) - index * 60_000, {
        id: `s${index}`,
        goal: `Goal ${index}`,
        // One completed session today keeps the streak honest.
        endedAt: at(2026, 11, 29, 8, 0),
      }),
    );
    for (const session of sessions) {
      store.seedSession(session);
      await api.recordSessionActivity(session.id);
    }

    const { result } = renderHook(() => useActivityData("uid-1", api));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(result.current.items).toHaveLength(40);
    expect(result.current.nextBefore).not.toBeNull();
    expect(result.current.sessions).toHaveLength(45);
    expect(result.current.summary?.timeZone).toBe("UTC");
    expect(result.current.summary?.today).toBe("2026-11-29");

    act(() => result.current.loadEarlier());
    await waitFor(() => expect(result.current.items).toHaveLength(45));
    expect(result.current.nextBefore).toBeNull();
    expect(result.current.loadingMore).toBe(false);
  });

  it("does not load earlier without a cursor", async () => {
    const { api } = apiWith();
    const { result } = renderHook(() => useActivityData("uid-2", api));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.loadEarlier());
    expect(result.current.items).toHaveLength(0);
  });

  it("reports a failed read and offers a retry", async () => {
    let calls = 0;
    const failing = {
      readActivity: async () => {
        calls += 1;
        throw new Error("offline");
      },
      readCheckIns: async () => {
        throw new Error("offline");
      },
      readSessions: async () => {
        throw new Error("offline");
      },
    };
    const { result } = renderHook(() => useActivityData("uid-3", failing));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.items).toEqual([]);
    expect(calls).toBe(1);
    act(() => result.current.retry());
    await waitFor(() => expect(calls).toBe(2));
  });
});
