import {
  Award01Icon,
  Calendar03Icon,
  DashboardSquare01Icon,
  Settings01Icon,
  TaskDone01Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";

export type AppPage = "dashboard" | "routines" | "activity" | "achievements" | "settings";

/** The app's destinations, in sidebar order (PRD 9.3, 9.11 to 9.15). */
export const APP_NAV: readonly { id: AppPage; label: string; icon: IconSvgElement }[] = [
  { id: "dashboard", label: "Dashboard", icon: DashboardSquare01Icon },
  { id: "routines", label: "Routines", icon: Calendar03Icon },
  { id: "activity", label: "Activity", icon: TaskDone01Icon },
  { id: "achievements", label: "Achievements", icon: Award01Icon },
  { id: "settings", label: "Settings", icon: Settings01Icon },
];

export type ShellUser = { kind: "guest" } | { kind: "google"; name: string; email: string };

export type ModelStatus = "loading" | "ready";
