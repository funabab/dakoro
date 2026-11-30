import { ProgressCircle } from "@heroui/react";
import { Alert02Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CSSProperties } from "react";
import { BuddyAvatar } from "../../shared/buddy/BuddyAvatar";
import { Emoji } from "../../shared/Emoji";
import { ERI_ART } from "../../shared/eri-art";
import type { BuddyLook, BuddyStatus, SessionClock } from "./types";

const STATUS_LABEL: Record<Exclude<BuddyStatus, "none">, string> = {
  calm: "Buddy sees you on task",
  curious: "Buddy noticed something off task",
  thinking: "Buddy thinks you've drifted",
  talking: "Buddy is nudging you",
  issue: "Buddy is having an issue",
  done: "Completed",
};

/** Eri's heads, the moods the session draws (owner, round 5). */
type EriMood = "calm" | "curious" | "thinking" | "talking" | "cheer" | "oops";

/**
 * Eri's head follows Buddy's mood, so the default avatar feels alive:
 * calm, curious, thinking, talking for a nudge, cheering for a completed
 * session and "oops" while Buddy is having an issue (owner, round 5).
 */
const ERI_MOOD: Record<BuddyStatus, EriMood> = {
  none: "calm",
  calm: "calm",
  curious: "curious",
  thinking: "thinking",
  talking: "talking",
  issue: "oops",
  done: "cheer",
};

/**
 * Buddy in the session: Buddy's avatar (Eri by default, or the user's
 * DiceBear character) inside a ring that drains with
 * the session's time, and one badge for what Buddy is seeing. The same
 * face is used in the tab and in Buddy's picture-in-picture window, so
 * the two always read as one Buddy.
 */
export function BuddyFace({
  size,
  clock,
  status,
  look = { kind: "eri" },
  busy = false,
  badgeSize,
  badge: badgePlace = "corner",
}: {
  /** Outer diameter in CSS pixels. */
  size: number;
  clock: SessionClock;
  status: BuddyStatus;
  /** Eri unless the user picked a DiceBear character. */
  look?: BuddyLook;
  /** Buddy is working out a reply: the ring turns until it answers. */
  busy?: boolean;
  /** Badge diameter; defaults to 30% of the face. Larger in Buddy's window. */
  badgeSize?: number;
  /**
   * Where the badge sits. `corner` overlaps the ring's lower right, which
   * suits a large face. `beside` hangs it outside the ring, so on a small
   * face (Buddy's window) it never covers the avatar.
   */
  badge?: "corner" | "beside";
}) {
  const left = clock.totalSeconds > 0 ? clock.leftSeconds / clock.totalSeconds : 0;
  const badge = badgeSize ?? Math.max(22, Math.round(size * 0.3));
  return (
    <div
      className="buddy-face"
      data-badge={badgePlace}
      data-clock={clock.state}
      data-status={status}
      style={{ "--face": `${size}px`, "--badge": `${badge}px` } as CSSProperties}
    >
      <ProgressCircle
        aria-label="Time left"
        className="buddy-face__ring"
        isIndeterminate={busy}
        value={status === "done" ? 100 : left * 100}
      >
        <ProgressCircle.Track>
          <ProgressCircle.TrackCircle strokeWidth={size >= 96 ? 1.4 : 2.4} />
          <ProgressCircle.FillCircle strokeWidth={size >= 96 ? 1.4 : 2.4} />
        </ProgressCircle.Track>
      </ProgressCircle>
      <span className="buddy-face__avatar" data-look={look.kind}>
        <BuddyPicture look={look} mood={busy ? "thinking" : ERI_MOOD[status]} size={size} />
      </span>
      {/* The badge keeps its place in every state, so nothing shifts. */}
      <span className="buddy-face__badge" data-shown={status !== "none" || undefined}>
        {status === "none" ? null : (
          <span
            className="buddy-face__badge-in"
            key={status}
            role="img"
            title={STATUS_LABEL[status]}
          >
            <span className="sr-only">{STATUS_LABEL[status]}</span>
            {status === "issue" ? (
              <HugeiconsIcon icon={Alert02Icon} size={badge * 0.6} strokeWidth={2.4} />
            ) : status === "done" ? (
              <HugeiconsIcon icon={Tick02Icon} size={badge * 0.6} strokeWidth={3} />
            ) : (
              <Emoji name={status} size={Math.round(badge * 0.82)} />
            )}
          </span>
        )}
      </span>
    </div>
  );
}

/**
 * Buddy's avatar on its round plate: Eri's head for the mood, or the
 * user's character. The heads are drawn head-and-shoulders, so they fill
 * a circle at any size, down to the 56 pixel face in Buddy's window.
 */
function BuddyPicture({ look, mood, size }: { look: BuddyLook; mood: EriMood; size: number }) {
  if (look.kind === "dicebear") return <BuddyAvatar avatar={look} label="Buddy" size={size} />;
  const art = ERI_ART[`eri-head-${mood}`];
  return (
    <picture className="buddy-face__eri" key={mood}>
      <source sizes={`${size}px`} srcSet={art.avifSrcset} type="image/avif" />
      <img
        alt="Buddy"
        decoding="async"
        draggable={false}
        height={size}
        sizes={`${size}px`}
        src={art.src}
        srcSet={art.webpSrcset}
        width={size}
      />
    </picture>
  );
}

/**
 * Buddy without the ring or the badge, for moments that are about the
 * user and not the time: Buddy cheering under new awards (owner, round 5:
 * the user's own Buddy, Eri only when they kept the default).
 */
export function BuddyPortrait({
  look = { kind: "eri" },
  mood = "cheer",
  size,
}: {
  look?: BuddyLook;
  mood?: EriMood;
  size: number;
}) {
  return (
    <span className="buddy-portrait" style={{ "--face": `${size}px` } as CSSProperties}>
      <BuddyPicture look={look} mood={mood} size={size} />
    </span>
  );
}
