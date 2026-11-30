import { Button } from "@heroui/react";
import {
  ChatBotIcon,
  CpuIcon,
  Globe02Icon,
  Notification03Icon,
  PaintBoardIcon,
  Tick02Icon,
  Timer02Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { SETTINGS_SECTIONS, type SettingsSection } from "./types";

const SECTIONS: Record<SettingsSection, { label: string; icon: IconSvgElement }> = {
  appearance: { label: "Appearance", icon: PaintBoardIcon },
  "time-zone": { label: "Time zone", icon: Globe02Icon },
  buddy: { label: "You and Buddy", icon: ChatBotIcon },
  sessions: { label: "Session defaults", icon: Timer02Icon },
  notifications: { label: "Notifications", icon: Notification03Icon },
  models: { label: "Models and storage", icon: CpuIcon },
  account: { label: "Account and data", icon: UserCircleIcon },
};

/**
 * `saved` shows the tick for a moment after a change. `failed` stays, on the
 * section whose setting didn't save, until a retry or a later save succeeds.
 */
export type SaveState = "idle" | "saved" | "failed";

/**
 * Settings (PRD 9.15): a second, quieter list of sections beside the
 * content, and one section shown at a time, like most apps' settings.
 * Every setting saves as it is changed, so there is no Save button: a
 * tick in the heading says it went through.
 */
export function SettingsPage({
  initial = "appearance",
  save = "idle",
  failedIn,
  onRetry,
  onSectionChange,
  sections,
}: {
  /** The section shown first. */
  initial?: SettingsSection;
  /** The user chose another section (the address keeps it). */
  onSectionChange?: (section: SettingsSection) => void;
  save?: SaveState;
  /**
   * The section whose setting didn't save. "Couldn't save" shows only while
   * that section is open; every section when omitted.
   */
  failedIn?: SettingsSection;
  onRetry?: () => void;
  /** Each section's content, by id. */
  sections: Record<SettingsSection, ReactNode>;
}) {
  const [current, setCurrent] = useState<SettingsSection>(initial);

  // Narrow screens: the list is one row, so keep the chosen section in view.
  const nav = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the section changes
  useEffect(() => {
    const item = nav.current?.querySelector<HTMLElement>("[aria-current]");
    const row = nav.current;
    if (!item || !row || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [current]);

  // A failed save is said where it happened, not over every section.
  const shown: SaveState =
    save === "failed" && failedIn !== undefined && failedIn !== current ? "idle" : save;

  return (
    <section aria-labelledby="settings-title" className="page set">
      <header className="page__head">
        <h1 className="page__title" id="settings-title" tabIndex={-1}>
          Settings
        </h1>
        {/* Always there, so saving moves nothing. */}
        <p aria-live="polite" className="set-save" data-state={shown}>
          {shown === "saved" ? (
            <>
              <HugeiconsIcon aria-hidden="true" icon={Tick02Icon} size={16} strokeWidth={2.4} />
              Saved
            </>
          ) : null}
          {shown === "failed" ? (
            <>
              Couldn't save
              <Button onPress={onRetry} size="sm" variant="secondary">
                Try again
              </Button>
            </>
          ) : null}
        </p>
      </header>
      <div className="set__cols">
        <nav aria-label="Settings" className="set-nav" ref={nav}>
          {SETTINGS_SECTIONS.map((id) => (
            <Button
              aria-current={current === id ? "true" : undefined}
              className="set-nav__item"
              key={id}
              onPress={() => {
                setCurrent(id);
                onSectionChange?.(id);
              }}
              variant="ghost"
            >
              <HugeiconsIcon icon={SECTIONS[id].icon} size={20} strokeWidth={1.8} />
              {SECTIONS[id].label}
            </Button>
          ))}
        </nav>
        <div className="set__body">{sections[current]}</div>
      </div>
    </section>
  );
}
