import { AlertDialog, Button } from "@heroui/react";
import type { AuthCredential } from "firebase/auth";
import { type ReactNode, useState } from "react";
import {
  switchToExistingAccount as defaultSwitchToExistingAccount,
  upgradeGuestToGoogle as defaultUpgradeGuestToGoogle,
  type GuestUpgrade,
} from "./actions";
import { describeSignInError, type SignInProblem } from "./errors";

/** Everything except the quiet close, which gets no message (PRD 9.2). */
type GuestSignInProblem = Exclude<SignInProblem, { kind: "quiet" }>;

type GuestSignInState =
  | { kind: "idle" }
  | { kind: "pending"; step: "upgrade" | "confirm" }
  | { kind: "confirm"; credential: AuthCredential; email: string | null }
  | {
      kind: "error";
      problem: GuestSignInProblem;
      retry: "upgrade" | "confirm";
      credential: AuthCredential | null;
    };

export interface GuestSignInDeps {
  /** Defaults to the real link flow; tests inject a fake. */
  upgrade?: () => Promise<GuestUpgrade>;
  /** Defaults to the real account switch; tests inject a fake. */
  switchAccount?: (credential: AuthCredential) => Promise<void>;
}

export interface GuestSignIn {
  pending: boolean;
  /** Opens Google's window and links or reports an existing account. */
  start: () => void;
  /** Warned, then confirmed: delete the guest's records and switch. */
  confirm: () => void;
  /** The warning or error goes away; the guest stays signed in. */
  cancel: () => void;
  /** Runs the failed step again. */
  retry: () => void;
  /** The warning and error dialogs; render once beside the trigger. */
  dialog: ReactNode;
}

/**
 * The guest's route to Google (PRD 9.2). A guest's first attempt links the
 * credential to the anonymous user, so nothing is lost. If Google already
 * has a Dakoro account, the warning comes before any change; only its
 * confirmation deletes the guest's records and switches accounts.
 *
 * Failures use the sign-in screen's own messages: a closed popup is quiet,
 * a blocked or offline attempt gets a clear dialog with Try again.
 */
export function useGuestSignIn(deps: GuestSignInDeps = {}): GuestSignIn {
  const upgrade = deps.upgrade ?? defaultUpgradeGuestToGoogle;
  const switchAccount = deps.switchAccount ?? defaultSwitchToExistingAccount;
  const [state, setState] = useState<GuestSignInState>({ kind: "idle" });

  const fail = (
    error: unknown,
    retry: "upgrade" | "confirm",
    credential: AuthCredential | null,
  ) => {
    const problem = describeSignInError(error);
    if (problem.kind !== "quiet") {
      console.error("Dakoro couldn't finish signing the guest in.", error);
    }
    setState(
      problem.kind === "quiet" ? { kind: "idle" } : { kind: "error", problem, retry, credential },
    );
  };

  const runUpgrade = async () => {
    setState({ kind: "pending", step: "upgrade" });
    try {
      const outcome = await upgrade();
      setState(
        outcome.kind === "existing-account"
          ? { kind: "confirm", credential: outcome.credential, email: outcome.email }
          : { kind: "idle" },
      );
    } catch (error) {
      fail(error, "upgrade", null);
    }
  };

  const runConfirm = async (credential: AuthCredential) => {
    setState({ kind: "pending", step: "confirm" });
    try {
      await switchAccount(credential);
      setState({ kind: "idle" });
    } catch (error) {
      fail(error, "confirm", credential);
    }
  };

  const start = () => void runUpgrade();
  const confirm = () => {
    if (state.kind === "confirm") void runConfirm(state.credential);
    else if (state.kind === "error" && state.retry === "confirm" && state.credential) {
      void runConfirm(state.credential);
    }
  };
  const cancel = () => setState({ kind: "idle" });
  const retry = () => {
    if (state.kind !== "error") return;
    if (state.retry === "confirm" && state.credential) void runConfirm(state.credential);
    else start();
  };

  return {
    pending: state.kind === "pending",
    start,
    confirm,
    cancel,
    retry,
    dialog: (
      <GuestSignInDialogs onCancel={cancel} onConfirm={confirm} onRetry={retry} state={state} />
    ),
  };
}

function GuestSignInDialogs({
  state,
  onConfirm,
  onCancel,
  onRetry,
}: {
  state: GuestSignInState;
  onConfirm: () => void;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const warning =
    state.kind === "confirm" || (state.kind === "pending" && state.step === "confirm");
  const error = state.kind === "error" ? state.problem : null;
  if (!warning && !error) return null;

  const busy = state.kind === "pending";
  return (
    <AlertDialog isOpen onOpenChange={(open) => !open && !busy && onCancel()}>
      <AlertDialog.Trigger className="hidden" />
      <AlertDialog.Backdrop>
        <AlertDialog.Container size="sm">
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Heading>
                {warning ? "This Google account already has Dakoro data" : errorTitle(error)}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              {warning ? (
                <div className="guest-upgrade">
                  {state.kind === "confirm" && state.email ? (
                    <p>
                      <strong>{state.email}</strong> already has a Dakoro account.
                    </p>
                  ) : null}
                  <p>
                    Signing in opens that account. This browser&apos;s guest records — sessions,
                    streak, awards and routines — won&apos;t carry over, and will be deleted.
                  </p>
                </div>
              ) : (
                <p>{error?.message}</p>
              )}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              {warning ? (
                <>
                  <Button isDisabled={busy} onPress={onCancel} variant="secondary">
                    Stay a guest
                  </Button>
                  <Button isPending={busy} onPress={onConfirm} variant="danger">
                    Sign in and delete guest data
                  </Button>
                </>
              ) : (
                <>
                  <Button onPress={onCancel} variant="secondary">
                    Close
                  </Button>
                  <Button onPress={onRetry} variant="primary">
                    Try again
                  </Button>
                </>
              )}
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}

function errorTitle(problem: GuestSignInProblem | null): string {
  if (problem?.kind === "blocked") return "Your browser blocked the Google window";
  if (problem?.kind === "network") return "Couldn't reach Google";
  if (problem?.kind === "after-delete") return "Your guest data was deleted";
  if (problem?.kind === "delete-partial") return "Sign-in stopped part-way";
  return "Sign-in didn't finish";
}
