import { AlertDialog, Button } from "@heroui/react";
import type { ReactNode } from "react";

/**
 * The one confirmation the app asks before something can't be undone
 * (deleting a routine, removing a model, deleting the account): a short
 * question, one sentence on what goes and what stays, and two buttons.
 * A failure is said in the same dialog, in a line that is always there,
 * so the buttons don't move.
 */
export function ConfirmDialog({
  isOpen,
  onOpenChange,
  title,
  children,
  confirm,
  busy = false,
  confirmDisabled = false,
  error,
  onConfirm,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What goes and what stays, in a sentence. */
  children: ReactNode;
  /** The destructive button's words, e.g. "Delete routine". */
  confirm: string;
  busy?: boolean;
  /** Offline: the action waits, without pretending to run (PRD 9.18). */
  confirmDisabled?: boolean;
  error?: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog isOpen={isOpen} onOpenChange={onOpenChange}>
      <AlertDialog.Backdrop>
        <AlertDialog.Container placement="center" size="sm">
          <AlertDialog.Dialog className="confirm">
            <AlertDialog.Header>
              <AlertDialog.Heading>{title}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{children}</p>
              <p aria-live="polite" className="confirm__error">
                {error ?? ""}
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="secondary">
                Cancel
              </Button>
              <Button
                isPending={busy}
                isDisabled={confirmDisabled}
                onPress={onConfirm}
                variant="danger"
              >
                {confirm}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}
