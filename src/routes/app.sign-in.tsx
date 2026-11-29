import { createFileRoute } from "@tanstack/react-router";
import { SignInScreen } from "../app/auth/SignInScreen";
import { useAppGate } from "../app/gate/AppGate";

export const Route = createFileRoute("/app/sign-in")({
  component: SignInRoute,
});

function SignInRoute() {
  const gate = useAppGate();
  // The gate redirects before the outlet renders; this guard keeps the screen
  // from appearing during the transition.
  return gate.step?.kind === "sign-in" ? <SignInScreen /> : null;
}
