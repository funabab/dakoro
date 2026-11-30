import { createFileRoute } from "@tanstack/react-router";
import { RoutinesScreen } from "../features/routines/RoutinesScreen";

export const Route = createFileRoute("/app/routines")({
  component: RoutinesScreen,
});
