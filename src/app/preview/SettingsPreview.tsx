import { useEffect, useState } from "react";
import { useThemeState } from "../../design-system/theme";
import { seedAt } from "../buddy/avatar";
import { type SaveState, SettingsPage } from "../settings/SettingsPage";
import { AccountSection, ModelsSection, NotificationsSection } from "../settings/sections-system";
import {
  AppearanceSection,
  BuddySection,
  SessionDefaultsSection,
  TimeZoneSection,
} from "../settings/sections-you";
import {
  DEFAULT_SETTINGS,
  type ModelState,
  type NotificationStatus,
  SETTINGS_SECTIONS,
  type Settings,
  type SettingsSection,
} from "../settings/types";

type Search = Record<string, string | undefined>;

const MODELS: readonly ModelState[] = [
  { id: "nano", name: "Gemini Nano", use: "Buddy's thinking", status: "ready" },
  { id: "voice", name: "Phonon", use: "Buddy's voice", status: "ready" },
  { id: "speech", name: "Chrome's speech pack", use: "Your voice", status: "ready" },
];

/**
 * Settings in the preview: `page=settings` plus `layout=page`,
 * `section=<id>`, `user=guest|google`, `filled=1`, `zone=locked|failed`,
 * `notify=off|blocked`, `models=mixed`, `save=saved|failed`,
 * `picker=avatar|voice|zone` and `confirm=delete|delete-failed|remove`.
 * Changes are kept in memory, and the theme choice really switches it.
 */
export function SettingsPreview({ search, guest }: { search: Search; guest: boolean }) {
  const theme = useThemeState();
  const [settings, setSettings] = useState<Settings>({
    ...DEFAULT_SETTINGS,
    theme: (theme?.theme as Settings["theme"]) ?? "system",
    ...(search.filled
      ? {
          name: "Tola",
          avatar: { kind: "dicebear", style: "critters", seed: seedAt("critters", 8) },
          voice: "v12",
          mode: "focused",
          minutes: 45,
          music: true,
          modelUnloading: "after-unused",
          voiceSpeed: "faster",
        }
      : search.silent
        ? { speaksAloud: false }
        : {}),
  });
  const [save, setSave] = useState<SaveState>(
    search.save === "failed" ? "failed" : search.save === "saved" ? "saved" : "idle",
  );
  const [notify, setNotify] = useState<NotificationStatus>(
    search.notify === "off" || search.notify === "blocked" ? search.notify : "on",
  );
  const [models, setModels] = useState<readonly ModelState[]>(
    search.models === "mixed"
      ? [
          { ...MODELS[0], status: "downloading", fraction: 0.42 } as ModelState,
          { ...MODELS[1], status: "missing" } as ModelState,
          { ...MODELS[2], status: "failed" } as ModelState,
        ]
      : MODELS,
  );

  useEffect(() => {
    if (save !== "saved" || search.save === "saved") return;
    const timer = setTimeout(() => setSave("idle"), 1800);
    return () => clearTimeout(timer);
  }, [save, search.save]);

  function change(next: Partial<Settings>) {
    setSettings((now) => ({ ...now, ...next }));
    if (next.theme) theme?.setTheme(next.theme);
    if (search.save !== "failed") setSave("saved");
  }
  const setModel = (id: ModelState["id"], status: ModelState["status"]) =>
    setModels((now) => now.map((model) => (model.id === id ? { ...model, status } : model)));

  const initial = SETTINGS_SECTIONS.find((id) => id === search.section) ?? "appearance";
  const props = { settings, onChange: change };
  const sections: Record<SettingsSection, React.ReactNode> = {
    appearance: <AppearanceSection {...props} />,
    "time-zone": (
      <TimeZoneSection
        error={search.zone === "failed" ? "Couldn't change it. Check your connection." : undefined}
        offline={search.net === "offline"}
        startOpen={search.picker === "zone"}
        state={{
          zone: "Africa/Lagos",
          lockedUntil: search.zone === "locked" ? "14 December" : undefined,
          nextAfterChange: "29 December",
        }}
      />
    ),
    buddy: (
      <BuddySection
        {...props}
        picker={search.picker === "avatar" || search.picker === "voice" ? search.picker : undefined}
      />
    ),
    sessions: <SessionDefaultsSection {...props} maxMinutes={180} />,
    notifications: (
      <NotificationsSection {...props} onTurnOn={() => setNotify("on")} status={notify} />
    ),
    models: (
      <ModelsSection
        {...props}
        confirmRemove={search.confirm === "remove" ? "nano" : undefined}
        models={models}
        onDownload={(model) => setModel(model.id, "ready")}
        onRemove={(model) => setModel(model.id, "missing")}
      />
    ),
    account: (
      <AccountSection
        account={
          guest
            ? { kind: "guest" }
            : { kind: "google", name: "Tola Adeyemi", email: "tola@example.com" }
        }
        confirmDelete={Boolean(search.confirm?.startsWith("delete"))}
        deleteError={
          search.confirm === "delete-failed" ? "Couldn't delete. Check your connection." : undefined
        }
      />
    ),
  };
  return (
    <SettingsPage
      initial={initial}
      layout={search.layout === "page" ? "page" : "one"}
      onRetry={() => setSave("saved")}
      save={save}
      sections={sections}
    />
  );
}
