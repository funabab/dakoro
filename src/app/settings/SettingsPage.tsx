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

/** `saved` shows the tick for a moment after a change; `failed` stays until retried. */
export type SaveState = "idle" | "saved" | "failed";

/**
 * Settings (PRD 9.15): a second, quieter list of sections beside the
 * content, and the sections themselves. Two structures were drawn for the
 * owner. "One at a time" (A) shows only the chosen section, like most
 * apps' settings; "one page" (B) stacks all seven and the list scrolls to
 * them. Every setting saves as it is changed, so there is no Save button:
 * a tick in the heading says it went through.
 */
export function SettingsPage({
  layout = "one",
  initial = "appearance",
  save = "idle",
  onRetry,
  sections,
}: {
  layout?: "one" | "page";
  /** The section shown first. */
  initial?: SettingsSection;
  save?: SaveState;
  onRetry?: () => void;
  /** Each section's content, by id. */
  sections: Record<SettingsSection, ReactNode>;
}) {
  const [current, setCurrent] = useState<SettingsSection>(initial);
  const body = useRef<HTMLDivElement>(null);

  // One page: the list follows the scroll.
  useEffect(() => {
    if (layout !== "page" || !body.current) return;
    const seen = new IntersectionObserver(
      (entries) => {
        const top = entries.find((entry) => entry.isIntersecting);
        if (top) setCurrent(top.target.id as SettingsSection);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    for (const group of body.current.querySelectorAll(".set-group")) seen.observe(group);
    return () => seen.disconnect();
  }, [layout]);

  // Narrow screens: the list is one row, so keep the chosen section in view.
  const nav = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the section changes
  useEffect(() => {
    const item = nav.current?.querySelector<HTMLElement>("[aria-current]");
    const row = nav.current;
    if (!item || !row || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [current]);

  function go(id: SettingsSection) {
    setCurrent(id);
    if (layout !== "page") return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = document.getElementById(id);
    target?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    target?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }

  return (
    <section aria-labelledby="settings-title" className="page set" data-layout={layout}>
      <header className="page__head">
        <h1 className="page__title" id="settings-title">
          Settings
        </h1>
        {/* Always there, so saving moves nothing. */}
        <p aria-live="polite" className="set-save" data-state={save}>
          {save === "saved" ? (
            <>
              <HugeiconsIcon aria-hidden="true" icon={Tick02Icon} size={16} strokeWidth={2.4} />
              Saved
            </>
          ) : null}
          {save === "failed" ? (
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
              onPress={() => go(id)}
              variant="ghost"
            >
              <HugeiconsIcon icon={SECTIONS[id].icon} size={20} strokeWidth={1.8} />
              {SECTIONS[id].label}
            </Button>
          ))}
        </nav>
        <div className="set__body" ref={body}>
          {layout === "page"
            ? SETTINGS_SECTIONS.map((id) => <div key={id}>{sections[id]}</div>)
            : sections[current]}
        </div>
      </div>
    </section>
  );
}
