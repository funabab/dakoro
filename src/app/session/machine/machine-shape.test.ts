import { describe, expect, it } from "vitest";
import type { StateNode } from "xstate";
import { createSessionMachine } from "./machine";
import { createFakeSessionDeps } from "./test-harness";
import type { SessionContext, SessionEvent } from "./types";

/** Promise actors the machine awaits; each must have a timeout or escape. */
const AWAITED_ACTORS = new Set([
  "judge",
  "buddyReply",
  "reloadModel",
  "settleScreen",
  "startSession",
  "saveSession",
]);

/**
 * Liveness invariant: no state may wait forever on an injected call. Every
 * non-final atomic state must have an event, an `always` transition, a delay
 * or an invoked actor with a completion/error/timeout transition. Walking the
 * machine definition catches a new wait state added without an exit.
 */
describe("session machine shape", () => {
  it("gives every non-final state a way out", () => {
    const fake = createFakeSessionDeps(() => 0);
    const machine = createSessionMachine(fake.deps);
    const missing: string[] = [];

    const walk = (node: StateNode<SessionContext, SessionEvent>, parentExit = false): void => {
      if (node.type === "final" || node.type === "history") return;
      const exits =
        node.transitions.size > 0 ||
        (node.always?.length ?? 0) > 0 ||
        (node.after?.length ?? 0) > 0 ||
        node.invoke.length > 0;
      const children = Object.values(node.states);
      if (children.length > 0) {
        // A compound state's handlers apply to its children; a parallel
        // state's handlers do not describe every child's own way out.
        const inherited = node.type === "compound" ? exits : false;
        for (const child of children) walk(child, inherited);
        return;
      }
      if (!exits && !parentExit) missing.push(node.path.join("."));

      const awaits = node.invoke.some((actor) => AWAITED_ACTORS.has(actor.src as string));
      const escapes = [...node.transitions.keys()].some(
        (event) =>
          !event.startsWith("xstate.done.actor.") && !event.startsWith("xstate.error.actor."),
      );
      if (awaits && node.after.length === 0 && !escapes) {
        missing.push(`${node.path.join(".")} (awaits without a timeout or escape)`);
      }
    };

    walk(machine.root);

    expect(missing).toEqual([]);
  });
});
