import { createFileRoute } from "@tanstack/react-router";
import { useAppGate } from "../app/gate/AppGate";
import { SettingsScreen } from "../app/settings/SettingsScreen";
import { isSettingsSection, type SettingsSection } from "../app/settings/types";

export const Route = createFileRoute("/app/settings")({
  // `?section=` keeps the section in the address, so a reload or a link from
  // elsewhere in the app (the credits page, a notice) opens the right one.
  validateSearch: (search: Record<string, unknown>): { section?: SettingsSection } =>
    isSettingsSection(search.section) ? { section: search.section } : {},
  component: SettingsRoute,
});

function SettingsRoute() {
  const gate = useAppGate();
  const { section } = Route.useSearch();
  return gate.step?.kind === "dashboard" ? <SettingsScreen section={section} /> : null;
}
