import { Button, Spinner } from "@heroui/react";
import {
  ArrowRight02Icon,
  ComputerScreenShareIcon,
  PictureInPictureOnIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { InfoTip, type InfoTipContent } from "../../../shared/InfoTip";
import { GoogleG } from "../../auth/GoogleG";
import { continueTip, SESSION_TIPS } from "../tips";
import type { SessionSetup } from "../types";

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
  canOpenWindow = true,
}: {
  onOpenWindow?: () => void;
  onEnd?: () => void;
  /**
   * False in a browser without Document Picture-in-Picture: a button that
   * can do nothing is not shown, and neither is the tip about the window.
   */
  canOpenWindow?: boolean;
}) {
  if (!canOpenWindow) {
    return (
      <ActionRow>
        <Button onPress={onEnd} size="lg" variant="secondary">
          End
        </Button>
      </ActionRow>
    );
  }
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
export function EndAction({ onEnd, disabled = false }: { onEnd?: () => void; disabled?: boolean }) {
  return (
    <ActionRow>
      <Button isDisabled={disabled} onPress={onEnd} size="lg" variant="secondary">
        End
      </Button>
    </ActionRow>
  );
}

/** "Did you finish?" and "Did I get it wrong?" */
export function YesNoActions({ onYes, onNo }: { onYes?: () => void; onNo?: () => void }) {
  return (
    <ActionRow>
      <Button onPress={onYes} size="lg" variant="primary">
        Yes
      </Button>
      <Button onPress={onNo} size="lg" variant="secondary">
        No
      </Button>
    </ActionRow>
  );
}

/** Ended early and not completed: resume the time that was left, or end. */
export function ContinueActions({
  left,
  where = "device",
  onContinue,
  onEnd,
}: {
  /** The time left as the clock writes it: "4:26". */
  left: string;
  /** An on-screen session shares the screen again before it resumes. */
  where?: SessionSetup["where"];
  onContinue?: () => void;
  onEnd?: () => void;
}) {
  return (
    <ActionRow about="Continue and End" tip={continueTip(where)}>
      <Button onPress={onContinue} size="lg" variant="primary">
        Continue
        <span className="ses-actions__detail">{left}</span>
      </Button>
      <Button onPress={onEnd} size="lg" variant="secondary">
        End
      </Button>
    </ActionRow>
  );
}

/** One way forward: after a completion, an error or the awards. */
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

/**
 * The guest reminder after a session (PRD 9.2, 9.7). Signing in goes
 * through the same upgrade seam as the sidebar card, so a new Google
 * account keeps the guest's records and an existing one warns first.
 * Not now still goes back to the dashboard.
 */
export function GuestActions({
  onSignIn,
  pending,
  onLater,
}: {
  onSignIn?: () => void;
  pending?: boolean;
  onLater?: () => void;
}) {
  return (
    <ActionRow>
      <Button isPending={pending} onPress={onSignIn} size="lg" variant="primary">
        <span className="si-g-plate">
          <GoogleG />
        </span>
        Sign in with Google
      </Button>
      <Button onPress={onLater} size="lg" variant="ghost">
        Not now
      </Button>
    </ActionRow>
  );
}
