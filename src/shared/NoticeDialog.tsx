import { AlertDialog, Button } from "@heroui/react";
import type { ReactNode } from "react";

/**
 * A dialog that explains what a choice means before the person makes it
 * (skipping a setup step, going back to one from Settings): a short title,
 * the explanation, and two buttons. `ConfirmDialog` is for what can't be
 * undone; nothing here is destructive, so the button that goes ahead is the
 * ordinary primary one.
 */
export function NoticeDialog({
  isOpen,
  onOpenChange,
  title,
  children,
  confirm,
  cancel = "Cancel",
  wide = false,
  onConfirm,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  /** The words on the button that goes ahead. */
  confirm: string;
  cancel?: string;
  /** Room for more than a sentence or two. */
  wide?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <AlertDialog.Container placement="center" size={wide ? "lg" : "sm"}>
        <AlertDialog.Dialog className="confirm">
          <AlertDialog.Header>
            <AlertDialog.Heading>{title}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>{children}</AlertDialog.Body>
          <AlertDialog.Footer>
            <Button slot="close" variant="secondary">
              {cancel}
            </Button>
            <Button
              onPress={() => {
                onOpenChange(false);
                onConfirm();
              }}
              variant="primary"
            >
              {confirm}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
