import { describe, expect, it, vi } from "vitest";
import {
  boxOf,
  DESKTOP,
  endsOnOneWord,
  mount,
  nextFrame,
  one,
  PHONE,
  SMALL_PHONE,
  scrollsSideways,
  shift,
  TABLET,
} from "#test/layout";
import { DEFAULT_BUDDY_PROFILE } from "../auth/buddy-profile";
import { SettingsPage } from "./SettingsPage";
import { AccountSection, ModelsSection, NotificationsSection } from "./sections-system";
import {
  AppearanceSection,
  BuddySection,
  SessionDefaultsSection,
  TimeZoneSection,
} from "./sections-you";
import { DEFAULT_SETTINGS } from "./settings";
import { timeZoneView } from "./time-zone";
import type { ModelState, SettingsSection } from "./types";

// The account section links to the public credits page.
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    Link: ({ to, children, className }: { to: string; children: unknown; className?: string }) => (
      <a className={className} href={to}>
        {children as never}
      </a>
    ),
  };
});

/**
 * Settings' layout rules (designer round 11, owner 2026-11-29): a model's
 * button keeps its place in every state, saving moves nothing, every section
 * fits a phone, and no hint ends on one word.
 */
const props = { settings: DEFAULT_SETTINGS, onChange: () => {} };
const NOW = Date.parse("2026-11-30T11:00:00Z");
const zone = timeZoneView({
  zone: "Africa/Lagos",
  history: [{ zone: "Europe/Berlin", until: NOW - 9 * 86_400_000 }],
  changedAt: NOW - 10 * 86_400_000,
  now: NOW,
  intervalDays: 30,
});

const model = (status: ModelState["status"], fraction?: number): ModelState[] => [
  { id: "nano", name: "Gemini Nano", use: "Buddy's thinking", status, fraction },
  { id: "voice", name: "Phonon", use: "Buddy's voice", status: "ready" },
  { id: "speech", name: "Chrome's speech pack", use: "Your voice", status: "ready" },
];

const SECTIONS: Record<SettingsSection, React.ReactNode> = {
  appearance: <AppearanceSection {...props} />,
  "time-zone": <TimeZoneSection intervalDays={30} view={zone} />,
  buddy: (
    <BuddySection
      {...props}
      onProfileChange={() => {}}
      profile={DEFAULT_BUDDY_PROFILE}
      voices={{ status: "loading" }}
    />
  ),
  sessions: <SessionDefaultsSection {...props} maxMinutes={180} />,
  notifications: <NotificationsSection {...props} status="blocked" />,
  models: <ModelsSection {...props} models={model("missing")} />,
  account: (
    <AccountSection account={{ kind: "google", name: "Tola Adeyemi", email: "tola@example.com" }} />
  ),
};

describe("settings: a model's button keeps its place in every state", () => {
  for (const viewport of [DESKTOP, PHONE]) {
    it(`at ${viewport.width}`, async () => {
      const screen = await mount(<ModelsSection {...props} models={model("checking")} />, viewport);
      const slot = () => boxOf(one(".set-model__slot"));
      const rows = () => [...document.querySelectorAll(".set-row")].map(boxOf);
      const firstSlot = slot();
      const firstRows = rows();
      // The approved slot is 116 by 40.
      expect(Math.round(firstSlot.width)).toBe(116);
      expect(Math.round(firstSlot.height)).toBe(40);
      for (const [status, fraction] of [
        ["missing", undefined],
        ["downloading", 0.07],
        ["downloading", 1],
        ["failed", undefined],
        ["ready", undefined],
        ["off", undefined],
        ["unsupported", undefined],
      ] as const) {
        await screen.rerender(<ModelsSection {...props} models={model(status, fraction)} />);
        await nextFrame();
        expect(shift(firstSlot, slot()), `the slot moved at ${status}`).toBeLessThanOrEqual(0.5);
        rows().forEach((row, index) => {
          expect(
            shift(firstRows[index] ?? row, row),
            `row ${index} moved at ${status}`,
          ).toBeLessThanOrEqual(0.5);
        });
      }
    });
  }
});

describe("settings: saving moves nothing", () => {
  it("keeps the heading and the section where they are when Saved or the retry shows", async () => {
    const screen = await mount(<SettingsPage sections={SECTIONS} />, PHONE);
    const before = { title: boxOf(one(".page__title")), body: boxOf(one(".set__body")) };
    for (const save of ["saved", "failed", "idle"] as const) {
      await screen.rerender(<SettingsPage save={save} sections={SECTIONS} />);
      await nextFrame();
      expect(
        shift(before.title, boxOf(one(".page__title"))),
        `title at ${save}`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        shift(before.body, boxOf(one(".set__body"))),
        `section at ${save}`,
      ).toBeLessThanOrEqual(0.5);
    }
  });
});

describe("settings: every section fits a phone and reads well", () => {
  const ids = Object.keys(SECTIONS) as SettingsSection[];

  for (const viewport of [PHONE, SMALL_PHONE]) {
    for (const id of ids) {
      it(`${id} never scrolls sideways at ${viewport.width}`, async () => {
        await mount(<SettingsPage initial={id} sections={SECTIONS} />, viewport);
        expect(scrollsSideways()).toBe(false);
      });
    }
  }

  for (const viewport of [DESKTOP, TABLET, PHONE, SMALL_PHONE]) {
    it(`no hint or label ends on one word at ${viewport.width}`, async () => {
      for (const id of ids) {
        const screen = await mount(<SettingsPage initial={id} sections={SECTIONS} />, viewport);
        for (const block of document.querySelectorAll(
          ".set-row__hint, .set-leaves li b, .set-group__title",
        )) {
          expect(endsOnOneWord(block), `${id}: “${block.textContent}”`).toBe(false);
        }
        screen.unmount();
      }
    });
  }
});
