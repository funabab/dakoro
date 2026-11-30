import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ACTIVE_SESSION_FALLBACK,
  type ActiveSessionSource,
  useActiveSession,
} from "./useActiveSession";

// The real source reaches for Firestore; every test passes its own.
vi.mock("~/lib/firebase", () => ({ getFirestoreDb: vi.fn() }));
vi.mock("~/lib/session/firestore-sessions", () => ({ createFirestoreSessionStore: vi.fn() }));

function source(goal: string | null | Error = "Pay the electricity bill") {
  let listener: ((active: boolean) => void) | null = null;
  const dispose = vi.fn();
  const stop = vi.fn();
  const built: ActiveSessionSource = {
    createPersistence: () => ({
      watchSlot(next) {
        listener = next;
        return stop;
      },
      dispose,
    }),
    readGoal: vi.fn(async () => {
      if (goal instanceof Error) throw goal;
      return goal;
    }),
  };
  return {
    source: built,
    dispose,
    stop,
    slot: (active: boolean) => act(() => listener?.(active)),
  };
}

describe("a session running in another tab or on another device (PRD 9.4)", () => {
  it("is nothing while no session holds the slot", () => {
    const { source: none, slot } = source();
    const { result } = renderHook(() => useActiveSession("uid-1", none));
    expect(result.current).toBeUndefined();
    slot(false);
    expect(result.current).toBeUndefined();
  });

  it("says so at once, then names the running session's goal", async () => {
    const { source: running, slot } = source("Pay the electricity bill");
    const { result } = renderHook(() => useActiveSession("uid-1", running));
    slot(true);
    expect(result.current).toBe(ACTIVE_SESSION_FALLBACK);
    await waitFor(() => expect(result.current).toBe("Pay the electricity bill"));
    expect(running.readGoal).toHaveBeenCalledWith("uid-1");
  });

  it("still blocks a start when the goal can't be read", async () => {
    const { source: unreadable, slot } = source(new Error("permission-denied"));
    const { result } = renderHook(() => useActiveSession("uid-1", unreadable));
    slot(true);
    await waitFor(() => expect(unreadable.readGoal).toHaveBeenCalled());
    expect(result.current).toBe(ACTIVE_SESSION_FALLBACK);
  });

  it("frees setup again when the session ends or its heartbeat goes stale", async () => {
    const { source: running, slot } = source();
    const { result } = renderHook(() => useActiveSession("uid-1", running));
    slot(true);
    await waitFor(() => expect(result.current).toBe("Pay the electricity bill"));
    slot(false);
    expect(result.current).toBeUndefined();
  });

  it("stops watching when the account leaves", () => {
    const { source: running, dispose, stop } = source();
    const { rerender, result } = renderHook(({ uid }) => useActiveSession(uid, running), {
      initialProps: { uid: "uid-1" as string | null },
    });
    rerender({ uid: null });
    expect(stop).toHaveBeenCalledOnce();
    expect(dispose).toHaveBeenCalledOnce();
    expect(result.current).toBeUndefined();
  });
});
