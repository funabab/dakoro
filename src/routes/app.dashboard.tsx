import { createFileRoute } from "@tanstack/react-router";
import { DashboardScreen } from "../app/dashboard/DashboardScreen";
import { useAppGate } from "../app/gate/AppGate";

export const Route = createFileRoute("/app/dashboard")({
  component: DashboardRoute,
});

function DashboardRoute() {
  const gate = useAppGate();
  return gate.step?.kind === "dashboard" ? <DashboardScreen /> : null;
}
