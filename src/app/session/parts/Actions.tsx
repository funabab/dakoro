import { Button, Spinner } from "@heroui/react";
import {
  ArrowRight02Icon,
  ComputerScreenShareIcon,
  PictureInPictureOnIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { InfoTip, type InfoTipContent } from "../../InfoTip";
import { SESSION_TIPS } from "../tips";

/**
 * A row of buttons for one moment. The first is the main one. An info tip
 * for the row hangs after the last button, outside the row's width, so
 * the buttons stay centred exactly where they are without it.
 */
export function ActionRow({
  children,
  about,
  tip,
}: {
  children: ReactNode;
  /** What the tip is about: its button is named "About <about>". */
  about?: string;
  tip?: InfoTipContent;
}) {
  return (
    <div className="ses-actions">
      {children}
      {about && tip ? (
        <span className="ses-tip-after">
          <InfoTip content={tip} label={about} placement="right" />
        </span>
      ) : null}
    </div>
  );
}

/**
 * Start of an on-screen session, and again after Continue (PRD 9.6, 9.7):
 * Share screen with End always beside it, so the user can back out.
 * While the on-device model loads, Share screen waits with a spinner and
 * keeps its size; End still works.
 */
export function ShareActions({
  loading = false,
  onShare,
  onEnd,
}: {
  /** Gemini Nano was unloaded and is loading again (PRD 9.10). */
  loading?: boolean;
  onShare?: () => void;
  onEnd?: () => void;
}) {
  return (
    <ActionRow about="sharing your screen" tip={SESSION_TIPS.share}>
      <Button isPending={loading} onPress={onShare} size="lg" variant="primary">
        {loading ? (
          <Spinner color="current" size="sm" />
        ) : (
          <HugeiconsIcon icon={ComputerScreenShareIcon} size={20} strokeWidth={2} />
        )}
        Share screen
      </Button>
      <Button onPress={onEnd} size="lg" variant="secondary">
        End
      </Button>
    </ActionRow>
  );
}

/** Start of an offline session: the click also lets Chrome open Buddy's window. */
export function StartActions({ onStart, onEnd }: { onStart?: () => void; onEnd?: () => void }) {
  return (
    <ActionRow>
      <Button onPress={onStart} size="lg" variant="primary">
        <HugeiconsIcon icon={PlayIcon} size={20} strokeWidth={2} />
        Start
      </Button>
      <Button onPress={onEnd} size="lg" variant="secondary">
        End
      </Button>
    </ActionRow>
  );
}

/**
 * While the timer runs: "Open Buddy window" is always offered, because
 * Chrome may not open the window by itself (PRD 9.5, 9.6), and End.
 */
export function WatchActions({
  onOpenWindow,
  onEnd,
}: {
  onOpenWindow?: () => void;
  onEnd?: () => void;
}) {
  return (
    <ActionRow about="Buddy's window" tip={SESSION_TIPS.buddyWindow}>
      <Button onPress={onOpenWindow} size="lg" variant="secondary">
        <HugeiconsIcon icon={PictureInPictureOnIcon} size={20} strokeWidth={1.8} />
        Open Buddy window
      </Button>
      <Button onPress={onEnd} size="lg" variant="secondary">
        End
      </Button>
    </ActionRow>
  );
}

/** The only thing to do while Buddy's models load: back out. */
export function EndAction({ onEnd }: { onEnd?: () => void }) {
  return (
    <ActionRow>
      <Button onPress={onEnd} size="lg" variant="secondary">
        End
      </Button>
    </ActionRow>
  );
}

/** One way forward: after an error or the end placeholder. */
export function NextAction({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <ActionRow>
      <Button onPress={onPress} size="lg" variant="primary">
        {label}
        <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
      </Button>
    </ActionRow>
  );
}
