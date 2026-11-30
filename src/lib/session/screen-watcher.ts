import type {
  FrameVerdict,
  ScreenSetup,
  SessionDeps,
  SessionScreenEvent,
} from "~/features/session/machine/types";
import { isQuotaError } from "~/lib/cloud-ai/types";
import type { FrameReader } from "./frame-reader";
import { modelLostReason } from "./nano";
import type { CapturedFrame, ScreenCapture } from "./screen";

export interface ScreenWatcherOptions {
  capture: ScreenCapture;
  readFrame: FrameReader["read"];
  /** Called when a reading is refused for the cloud's limit, before the event. */
  onCloudLimit?: () => void;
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
  const { capture, readFrame } = options;
  let send: ((event: SessionScreenEvent) => void) | null = null;
  let setup: ScreenSetup | null = null;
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
        if (setup === null) {
          frame.bitmap?.close();
          return;
        }
        const reading = await readFrame({
          goal: setup.goal,
          keyNames: setup.keyNames,
          image: { mimeType: frame.mimeType, data: frame.data },
          ...(frame.bitmap ? { bitmap: frame.bitmap } : {}),
        });
        deliverFrame(reading.verdict, frame.changed, reading.note);
      } catch (error) {
        const reason = modelLostReason(error);
        if (isQuotaError(error)) {
          // The cloud model's limit (a device without Gemini Nano): there is
          // nothing to reload. Stop reading and tell the machine, which ends
          // the session as Interrupted (PRD 9.6).
          if (!modelLost) {
            modelLost = true;
            capture.pause();
            options.onCloudLimit?.();
            send?.({ type: "CLOUD_LIMIT" });
          }
        } else if (reason !== null) {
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
    if (send === null || settling || modelLost) {
      frame.bitmap?.close();
      return;
    }
    if (inFlight !== null) {
      // A replaced frame was never read: free its bitmap.
      waiting?.bitmap?.close();
      waiting = frame;
      return;
    }
    startRead(frame);
  }

  return {
    watch(callback, nextSetup) {
      send = callback;
      setup = nextSetup;
      settling = false;
      modelLost = false;
      waiting = null;
      capture.start(accept);
    },

    unwatch() {
      send = null;
      setup = null;
      waiting = null;
      capture.unwatch();
    },

    async settle() {
      // The capture's in-flight grab is accepted and becomes the last read.
      // Once settling starts, a frame that arrives while a read is running
      // only replaces `waiting` and is dropped: the running read is the one
      // that counts (TECH-STACK 5.1).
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
