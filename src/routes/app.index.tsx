import { createFileRoute } from "@tanstack/react-router";

/**
 * `/app` itself. The gate decides where to go; this route only exists so the
 * exact path wins over the splat and the router doesn't warn about the
 * ambiguous `/app` match.
 */
export const Route = createFileRoute("/app/")({
  component: () => null,
});
