import { describe, expect, it } from "vitest";
import {
  beginSession,
  createTestSession,
  inLifecycle,
  inLifecycleChild,
  settle,
} from "./test-harness";

describe("session machine (smoke)", () => {
  it("walks setup, intro and sharing into watching", async () => {
    const session = createTestSession();
    const { actor } = session;

    await beginSession(session, { mode: "focused", share: null });

    expect(inLifecycleChild(actor, "sharingStart", "prompt")).toBe(true);
    expect(actor.getSnapshot().context.sessionId).toBeNull();

    actor.send({ type: "SHARE_STARTED", surface: "monitor" });
    await settle();

    expect(inLifecycleChild(actor, "watching", "active")).toBe(true);
    expect(actor.getSnapshot().context.sessionId).toBe("session-1");
    expect(actor.getSnapshot().context.remainingMs).toBe(25 * 60_000);
    expect(session.spies.persistenceStart).toHaveBeenCalledOnce();
  });

  it("starts an offline session into the timer", async () => {
    const session = createTestSession();
    await beginSession(session, { place: "offline" });
    expect(inLifecycle(actor(session), "offlineSession")).toBe(true);
  });
});

function actor(session: ReturnType<typeof createTestSession>) {
  return session.actor;
}
