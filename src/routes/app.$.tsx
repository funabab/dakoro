import { createFileRoute } from "@tanstack/react-router";

/**
 * Any other /app/... URL. The gate decides the real screen and replaces the
 * URL, so a signed-out visitor still lands on sign-in rather than a blank
 * not-found page (brief, routes).
 */
export const Route = createFileRoute("/app/$")({
  component: () => null,
});
