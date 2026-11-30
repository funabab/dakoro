import { createFileRoute } from "@tanstack/react-router";
import { NotFoundPage } from "../features/errors/NotFoundPage";

/**
 * Any other /app/... URL. Signed in, it is a 404 inside the shell; signed
 * out, or before onboarding is done, the gate replaces the URL with the
 * screen that has to come first, so this route never becomes a way around
 * sign-in.
 */
export const Route = createFileRoute("/app/$")({
  component: () => <NotFoundPage inApp />,
});
