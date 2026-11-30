import { Alert, Button } from "@heroui/react";
import { useEffect, useState } from "react";
import { useGuestSignIn } from "../auth/GuestSignIn";

/**
 * Whether this app open has already shown the return-visit reminder. A
 * reload starts a new open and shows it again; there is no "don't show
 * again" (PRD 9.2). The dashboard unmounts when the guest navigates away,
 * and coming back in the same open does not repeat the nudge; the sidebar's
 * standing card stays visible either way.
 */
let shownThisOpen = false;

/** Test seam: starts a new app open. */
export function resetGuestReminderForTests(): void {
  shownThisOpen = false;
}

/**
 * The return-visit reminder for a guest: one non-blocking notice above the
 * dashboard's content, once per app open (PRD 9.2). Signing in here upgrades
 * the guest in place, through the same warning and error dialogs as the
 * sidebar card.
 */
export function GuestReminder() {
  const signIn = useGuestSignIn();
  const [show] = useState(() => !shownThisOpen);

  useEffect(() => {
    shownThisOpen = true;
  }, []);

  if (!show) return null;

  return (
    <>
      <Alert className="dash__notice" status="accent">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>You&apos;re working as a guest</Alert.Title>
          <Alert.Description>
            Your sessions, streak, awards and routines live in this browser only. Signing in with
            Google keeps them on every device.
          </Alert.Description>
        </Alert.Content>
        <Button isPending={signIn.pending} onPress={signIn.start} size="sm" variant="secondary">
          Sign in with Google
        </Button>
      </Alert>
      {signIn.dialog}
    </>
  );
}
