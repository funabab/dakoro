import { useEffect, useState } from "react";
import { env } from "~/config/runtime";
import { getFirestoreDb } from "~/lib/firebase";
import { createFirestoreSessionStore } from "~/lib/session/firestore-sessions";
import { createSessionPersistence, type SessionPersistence } from "~/lib/session/persistence";
import { appClock } from "../../lib/clock";

/** What the screens say when the running session's goal can't be read. */
export const ACTIVE_SESSION_FALLBACK = "A session is running in another tab or on another device.";

/** The watcher's two parts, so a test can stand in for Firestore. */
export interface ActiveSessionSource {
  /** A persistence whose `watchSlot` reports another session's hold. */
  createPersistence(): Pick<SessionPersistence, "watchSlot" | "dispose">;
  /** The goal of the session holding the slot, or null when unreadable. */
  readGoal(uid: string): Promise<string | null>;
}

const firestoreSource: ActiveSessionSource = {
  createPersistence: () =>
    createSessionPersistence({
      store: createFirestoreSessionStore(),
      now: () => appClock.now(),
      heartbeatTimeoutMs: env.VITE_HEARTBEAT_TIMEOUT_SECONDS * 1000,
    }),
  async readGoal(uid) {
    const [{ doc, getDoc }, db] = await Promise.all([
      import("firebase/firestore"),
      getFirestoreDb(),
    ]);
    const slot = await getDoc(doc(db, "users", uid, "sessionState", "current"));
    const sessionId = slot.exists() ? slot.data().sessionId : null;
    if (typeof sessionId !== "string" || sessionId === "") return null;
    const session = await getDoc(doc(db, "users", uid, "sessions", sessionId));
    const goal = session.exists() ? session.data().goal : null;
    return typeof goal === "string" && goal.trim() !== "" ? goal : null;
  },
};

/**
 * Ends the session running in another tab or on another device, from here
 * (PRD 9.7; owner, 2026-11-30): it is saved as Interrupted and the slot is
 * freed, and the tab running it sees that at once and ends too. For when
 * that tab was closed, or can't be found, so a session can never be stuck
 * "in progress" for the three minutes its heartbeat takes to go stale.
 */
export async function endRunningSession(): Promise<void> {
  await createFirestoreSessionStore().endRunning({ now: appClock.now() });
}

/**
 * The goal of a session already running in another tab or on another device,
 * or undefined when there is none (PRD 9.4: one session at a time). The
 * dashboard's composer and the Start session window show it instead of the
 * setup, so nobody sets a session up only to be refused at the start.
 *
 * It follows the one-session slot live, with the same staleness rule the
 * session itself uses: a slot whose heartbeat stopped three minutes ago is a
 * crashed tab, not a running session, and never blocks a new one.
 */
export function useActiveSession(
  uid: string | null,
  source: ActiveSessionSource = firestoreSource,
): string | undefined {
  const [running, setRunning] = useState<string>();

  useEffect(() => {
    if (!uid) {
      setRunning(undefined);
      return;
    }
    let live = true;
    const persistence = source.createPersistence();
    const stop = persistence.watchSlot((active) => {
      if (!live) return;
      if (!active) {
        setRunning(undefined);
        return;
      }
      // Say so at once; the goal follows when it has been read.
      setRunning((current) => current ?? ACTIVE_SESSION_FALLBACK);
      source.readGoal(uid).then(
        (goal) => {
          if (live && goal) setRunning((current) => (current === undefined ? current : goal));
        },
        () => undefined,
      );
    });
    return () => {
      live = false;
      stop();
      persistence.dispose();
    };
  }, [uid, source]);

  return running;
}
