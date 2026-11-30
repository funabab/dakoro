import { AlertDialog, Button } from "@heroui/react";
import { Eri } from "../../shared/Eri";

/**
 * Why Buddy stopped (PRD 9.6, 9.7). Dakoro runs on a free AI plan, so a
 * person can hit its limit through no fault of their own. This says so
 * plainly: what happened, that their work is fine, and what to do next. It
 * is never an error box and never blames.
 *
 * - `"watching"`: a screen reading was refused mid-session. Sharing has
 *   stopped and the session is closed as Interrupted, which counts neither
 *   for nor against anyone.
 * - `"judge"`: the end check was refused. The session is still open, and
 *   Buddy asks "Did you finish?" behind this, so the outcome is the person's
 *   honest answer.
 */
export type CloudLimitDialogKind = "watching" | "judge";

const COPY: Record<
  CloudLimitDialogKind,
  { title: string; lead: string; rest: string; primary: string }
> = {
  watching: {
    title: "Buddy has to stop for now",
    lead: "Dakoro has reached the free limit of the AI that checks your screen. Nothing is wrong with your work.",
    rest: "Screen sharing has stopped, and this session won't count for or against you. Please try again later.",
    primary: "Back to dashboard",
  },
  judge: {
    title: "Buddy couldn't check this one",
    lead: "Dakoro has reached the free limit of the AI that reviews a session. Nothing is wrong with your work.",
    rest: "So Buddy will ask you how it went, and take your word for it.",
    primary: "Okay",
  },
};

/** Said only where it is true and useful: a device without Gemini Nano. */
export const NANO_HAS_NO_LIMIT_LINE =
  "A computer that can run Chrome's built-in AI reads the screen itself, without this limit.";

export function CloudLimitDialog({
  kind,
  withoutNano = false,
  onPrimary,
  onClose,
}: {
  /** What was refused, or null when there is nothing to say. */
  kind: CloudLimitDialogKind | null;
  /** This device has no Gemini Nano, so the cloud reads its screen. */
  withoutNano?: boolean;
  /** Back to dashboard, or Okay. */
  onPrimary: () => void;
  /** Dismissed without the main button (Escape, or Stay here). */
  onClose: () => void;
}) {
  if (kind === null) return null;
  const copy = COPY[kind];
  return (
    <AlertDialog isOpen onOpenChange={(isOpen) => !isOpen && onClose()}>
      {/* Opened by what happened in the session, not by a button. */}
      <AlertDialog.Trigger className="hidden" />
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container placement="center" size="sm">
          <AlertDialog.Dialog className="limit-dialog" data-kind={kind}>
            <AlertDialog.Header className="limit-dialog__head">
              <Eri pose="oops" size={88} />
              <AlertDialog.Heading className="limit-dialog__title">
                {copy.title}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="limit-dialog__body">
              <p className="limit-dialog__lead">{copy.lead}</p>
              <p>{copy.rest}</p>
              {withoutNano ? <p className="limit-dialog__aside">{NANO_HAS_NO_LIMIT_LINE}</p> : null}
            </AlertDialog.Body>
            <AlertDialog.Footer className="limit-dialog__actions">
              {kind === "watching" ? (
                <Button onPress={onClose} variant="secondary">
                  Stay here
                </Button>
              ) : null}
              <Button onPress={onPrimary} variant="primary">
                {copy.primary}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}
