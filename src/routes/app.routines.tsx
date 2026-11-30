import { createFileRoute } from "@tanstack/react-router";
import { RoutinesScreen } from "../app/routines/RoutinesScreen";

export const Route = createFileRoute("/app/routines")({
  component: RoutinesScreen,
});
