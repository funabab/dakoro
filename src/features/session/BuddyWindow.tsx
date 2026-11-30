import { Button } from "@heroui/react";
import { BuddyFace } from "./BuddyFace";
import { type BuddyLook, type BuddyStatus, formatClock, type SessionClock } from "./types";

/** The two nudges, word for word (PRD 9.6). */
export const NUDGE_TEXT = {
  drift: "Looks like you've drifted. Still on it?",
  idle: "Still there?",
} as const;

export const ISSUE_TEXT = "Having an issue. Trying again.";

/**
 * Buddy's picture-in-picture window (PRD 9.5, 9.6): the avatar, the timer,
 * the emoji for what Buddy is seeing, and End. Designed for the window's
 * real size, 300 by 136, and fluid from 240 wide, because Chrome clamps
 * the size and the user can drag it.
 *
 * The line under the top row always holds the goal, on one line that
 * ends in an ellipsis when it is long: the window is a glance, and the
 * whole goal is in the tab. Hovering shows it all, and assistive tech
 * reads it all. A nudge or the issue notice takes the goal's place and
 * gives it back, so the window never reflows. The emoji badge hangs
 * outside the ring so it never covers Buddy's avatar.
 * An offline session passes `status="none"`: there is no emoji at all.
 */
export function BuddyWindow({
  goal,
  clock,
  status,
  nudge,
  nudgeText,
  caption,
  look,
  onEnd,
}: {
  goal: string;
  clock: SessionClock;
  status: BuddyStatus;
  /** Shown at the talking stage, until the user is back on task. */
  nudge?: keyof typeof NUDGE_TEXT;
  /** The nudge's words where they differ: no conversation, so no question (PRD 9.6). */
  nudgeText?: string;
  /** Buddy's words as they are spoken, while a reply is live (PRD 9.9). */
  caption?: string;
  look?: BuddyLook;
  onEnd?: () => void;
}) {
  const message =
    caption || (status === "issue" ? ISSUE_TEXT : nudge ? (nudgeText ?? NUDGE_TEXT[nudge]) : null);
  return (
    <section aria-label="Buddy" className="bw" data-status={status}>
      <div className="bw__top">
        <BuddyFace
          badge="beside"
          badgeSize={26}
          clock={clock}
          look={look}
          size={56}
          status={status}
        />
        <time
          aria-label={`${formatClock(clock.leftSeconds)} left`}
          className="bw__clock"
          role="timer"
        >
          {formatClock(clock.leftSeconds)}
        </time>
        <Button onPress={onEnd} size="sm" variant="secondary">
          End
        </Button>
      </div>
      <div aria-live="polite" className="bw__line">
        <p className="bw__goal" data-shown={!message || undefined} title={goal}>
          {goal}
        </p>
        {message ? (
          <p
            className="bw__say deco-bubble deco-dither-shadow"
            data-caption={caption ? true : undefined}
            data-tone={status === "issue" && !caption ? "issue" : undefined}
          >
            {message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
