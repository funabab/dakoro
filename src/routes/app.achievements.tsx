import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "../app/shell/ComingSoon";

export const Route = createFileRoute("/app/achievements")({
  component: () => <ComingSoon title="Achievements" />,
});
