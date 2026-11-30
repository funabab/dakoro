import { createFileRoute } from "@tanstack/react-router";
import { ActivityScreen } from "../app/activity/ActivityScreen";

export const Route = createFileRoute("/app/activity")({
  component: ActivityScreen,
});
