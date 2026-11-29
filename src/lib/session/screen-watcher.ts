import type { FrameVerdict, SessionDeps, SessionScreenEvent } from "~/app/session/machine/types";
import type { FrameReader } from "./frame-reader";
import { modelLostReason } from "./nano";
import type { CapturedFrame, ScreenCapture } from "./screen";

export interface ScreenWatcherOptions {
  capture: ScreenCapture;
  readFrame: FrameReader["read"];
  /** The goal and key names of the session that is currently watching. */
  setup: () => { readonly goal: string; readonly keyNames: readonly string[] };
}

export type ScreenWatcher = Pick<
  SessionDeps["screen"],
  "watch" | "unwatch" | "settle" | "pause" | "resume" | "stopShare"
>;

/**
 * The screen watcher behind `SessionDeps.screen` (TECH-STACK 5.1).
 *
 * It never lets two Nano reads run at once. While a read is running, a newer
 * changed frame replaces the waiting one, so a busy screen cannot build a
 * backlog of stale work. `settle()` stops new capture, lets the frame that was
 * already being read reach the machine, then resolves; later frames are
 * dropped. Model failures become MODEL_LOST and pause the capture; the machine
 * owns the reload attempt and either resumes or ends with a technical issue.
 */
export function createScreenWatcher(options: ScreenWatcherOptions): ScreenWatcher {
  const { capture, readFrame, setup } = options;
  let send: ((event: SessionScreenEvent) => void) | null = null;
  let inFlight: Promise<void> | null = null;
  let waiting: CapturedFrame | null = null;
  let settling = false;
  let modelLost = false;

  function deliverFrame(verdict: FrameVerdict, changed: boolean, note?: string): void {
    if (!send) return;
    send(
      note === undefined
        ? { type: "FRAME_READ", verdict, changed }
        : { type: "FRAME_READ", verdict, changed, note },
    );
  }

  function startRead(frame: CapturedFrame): void {
    const run = (async () => {
      try {
        const current = setup();
        const reading = await readFrame({
          goal: current.goal,
          keyNames: current.keyNames,
          image: { mimeType: frame.mimeType, data: frame.data },
        });
        deliverFrame(reading.verdict, frame.changed, reading.note);
      } catch (error) {
        const reason = modelLostReason(error);
        if (reason !== null) {
          if (!modelLost) {
            modelLost = true;
            capture.pause();
            send?.({ type: "MODEL_LOST", reason });
          }
        } else {
          // A malformed or failed reading is not evidence of anything.
          deliverFrame("unsure", frame.changed);
        }
      }
    })();

    inFlight = run;
    void run.finally(() => {
      if (inFlight === run) inFlight = null;
      if (!settling && !modelLost && send !== null && waiting !== null) {
        const next = waiting;
        waiting = null;
        startRead(next);
      }
    });
  }

  function accept(frame: CapturedFrame): void {
    if (send === null || settling || modelLost) return;
    if (inFlight !== null) {
      waiting = frame;
      return;
    }
    startRead(frame);
  }

  return {
    watch(callback) {
      send = callback;
      settling = false;
      modelLost = false;
      waiting = null;
      capture.start(accept);
    },

    unwatch() {
      send = null;
      waiting = null;
      capture.unwatch();
    },

    async settle() {
      // The capture's own in-flight grab is the last frame that may become a
      // read. Accept it, then stop accepting anything new and wait for Nano.
      await capture.settle();
      settling = true;
      waiting = null;
      if (inFlight !== null) await inFlight;
    },

    pause() {
      capture.pause();
    },

    resume() {
      modelLost = false;
      waiting = null;
      capture.resume();
    },

    stopShare() {
      capture.stopShare();
    },
  };
}
