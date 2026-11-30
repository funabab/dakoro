import {
  Award01Icon,
  Calendar03Icon,
  DashboardSquare01Icon,
  Settings01Icon,
  TaskDone01Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";

export type AppPage = "dashboard" | "routines" | "activity" | "achievements" | "settings";

/** The router path for each destination; also what the sidebar's links use. */
export type AppPagePath =
  | "/app/dashboard"
  | "/app/routines"
  | "/app/activity"
  | "/app/achievements"
  | "/app/settings";

/** The app's destinations, in sidebar order (PRD 9.3, 9.11 to 9.15). */
export const APP_NAV: readonly {
  id: AppPage;
  label: string;
  icon: IconSvgElement;
  to: AppPagePath;
}[] = [
  { id: "dashboard", label: "Dashboard", icon: DashboardSquare01Icon, to: "/app/dashboard" },
  { id: "routines", label: "Routines", icon: Calendar03Icon, to: "/app/routines" },
  { id: "activity", label: "Activity", icon: TaskDone01Icon, to: "/app/activity" },
  { id: "achievements", label: "Achievements", icon: Award01Icon, to: "/app/achievements" },
  { id: "settings", label: "Settings", icon: Settings01Icon, to: "/app/settings" },
];

/** The destination a pathname belongs to, or null for any other path. */
export function appPageForPath(pathname: string): AppPage | null {
  return APP_NAV.find((item) => item.to === pathname)?.id ?? null;
}

export type ShellUser = { kind: "guest" } | { kind: "google"; name: string; email: string };
