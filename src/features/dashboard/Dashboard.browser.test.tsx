import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SAMPLE_AWARDS } from "#test/award-fakes";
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
import { Dashboard } from "./Dashboard";
import type { DashboardData } from "./types";

/**
 * The dashboard's layout rules, measured in a real browser: nothing jumps
 * when a state changes, the page never scrolls sideways, no line ends on one
 * word, and the award card covers nothing.
 */
const EMPTY: DashboardData = {
  name: "Friend",
  buddyAvatar: { kind: "eri" },
  streak: 0,
  doneToday: false,
  checkIns: [],
  today: "2026-11-30",
  upcoming: [],
  activity: [],
  recent: [],
  notifications: "granted",
  awards: [],
};

const FULL: DashboardData = {
  ...EMPTY,
  name: "Tola",
  streak: 12,
  doneToday: true,
  checkIns: Array.from({ length: 140 }, (_, index) => (index % 3 === 0 ? 2 : index % 2)),
  recent: [
    {
      id: "r1",
      goal: "Thesis chapter 3: tighten the argument in the second half and fix the references",
      where: "device",
      minutes: 45,
      mode: "locked-in",
    },
    { id: "r2", goal: "Practise guitar", where: "offline", minutes: 15 },
  ],
  upcoming: [
    {
      id: "u1",
      name: "Evening reading with the long novel",
      day: "2026-11-30",
      start: "19:00",
      end: "19:25",
      setup: "Relaxed · Offline",
      due: true,
      closesIn: 7,
    },
  ],
  activity: [
    {
      id: "a1",
      kind: "session-completed",
      tone: "done",
      title: "Completed “Thesis chapter 3: tighten the argument in the second half”",
      detail: "45 min · Buddy saw you finish",
      when: "16:42",
    },
  ],
};

describe("the dashboard: nothing jumps when a state changes", () => {
  for (const viewport of [DESKTOP, PHONE]) {
    it(`the notifications notice keeps its height when the answer is blocked, at ${viewport.width}`, async () => {
      const screen = await mount(
        <Dashboard data={{ ...EMPTY, notifications: "off" }} example="Clear my inbox" hour={9} />,
        viewport,
      );
      const hero = boxOf(one(".dash-hero"));
      await screen.rerender(
        <Dashboard
          data={{ ...EMPTY, notifications: "denied" }}
          example="Clear my inbox"
          hour={9}
        />,
      );
      await nextFrame();
      expect(shift(hero, boxOf(one(".dash-hero")))).toBeLessThanOrEqual(0.5);
    });

    it(`the first answer moves nothing below the lists, at ${viewport.width}`, async () => {
      const screen = await mount(
        <Dashboard data={EMPTY} example="Clear my inbox" hour={9} status="loading" />,
        viewport,
      );
      const loading = {
        hero: boxOf(one(".dash-hero")),
        upcoming: boxOf(one("#upcoming")),
        pair: boxOf(one(".dash__pair")),
      };
      // A first visit: the read lands with nothing in it.
      await screen.rerender(<Dashboard data={EMPTY} example="Clear my inbox" hour={9} />);
      await nextFrame();
      expect(shift(loading.hero, boxOf(one(".dash-hero")))).toBeLessThanOrEqual(0.5);
      expect(shift(loading.upcoming, boxOf(one("#upcoming")))).toBeLessThanOrEqual(0.5);
      expect(shift(loading.pair, boxOf(one(".dash__pair")))).toBeLessThanOrEqual(0.5);
      // And the same when the read fails instead.
      await screen.rerender(
        <Dashboard data={EMPTY} example="Clear my inbox" hour={9} status="error" />,
      );
      await nextFrame();
      expect(shift(loading.upcoming, boxOf(one("#upcoming")))).toBeLessThanOrEqual(0.5);
    });
  }

  it("the award card reserves its own room and covers nothing", async () => {
    await mount(<Dashboard data={{ ...FULL, awards: SAMPLE_AWARDS }} hour={19} />, PHONE);
    const card = one(".award-moment").getBoundingClientRect();
    window.scrollTo(0, document.documentElement.scrollHeight);
    await nextFrame();
    // Scrolled to the end, the last content sits wholly above the card.
    const last = one(".dash__pair").getBoundingClientRect();
    expect(last.bottom).toBeLessThanOrEqual(one(".award-moment").getBoundingClientRect().top + 0.5);
    expect(card.height).toBeGreaterThan(0);
    const join = one('[aria-label^="Join "]').getBoundingClientRect();
    expect(join.height).toBeGreaterThan(0);
  });
});

describe("the award card's carousel", () => {
  it("keeps the page behind it where it was, scrolled to the end", async () => {
    await mount(<Dashboard data={{ ...FULL, awards: SAMPLE_AWARDS }} hour={19} />, PHONE);
    window.scrollTo(0, document.documentElement.scrollHeight);
    await nextFrame();
    const before = {
      height: document.documentElement.scrollHeight,
      pair: boxOf(one(".dash__pair")),
    };
    await userEvent.click(page.getByRole("button", { name: /See the new awards?/ }));
    await expect.element(page.getByRole("dialog", { name: /New awards?/ })).toBeVisible();
    await nextFrame();
    expect(document.documentElement.scrollHeight).toBe(before.height);
    expect(shift(before.pair, boxOf(one(".dash__pair")))).toBeLessThanOrEqual(0.5);
  });
});

describe("the award card on a phone", () => {
  for (const viewport of [PHONE, SMALL_PHONE]) {
    it(`says how many awards without cutting the words, at ${viewport.width}`, async () => {
      const nine = Array.from({ length: 9 }, (_, index) => ({
        ...(SAMPLE_AWARDS[index % SAMPLE_AWARDS.length] as (typeof SAMPLE_AWARDS)[number]),
        id: `award-${index}`,
        title: `Award number ${index}`,
      }));
      await mount(<Dashboard data={{ ...FULL, awards: nine }} hour={19} />, viewport);
      const title = one(".award-moment__title");
      expect(title.textContent).toBe("9 new awards");
      expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
    });
  }
});

describe("the dashboard: it fits a phone", () => {
  for (const viewport of [PHONE, SMALL_PHONE]) {
    it(`never scrolls sideways at ${viewport.width}, empty or full`, async () => {
      const screen = await mount(<Dashboard data={EMPTY} hour={9} />, viewport);
      expect(scrollsSideways()).toBe(false);
      await screen.rerender(
        <Dashboard data={{ ...FULL, notifications: "denied" }} guest={undefined} hour={9} />,
      );
      await nextFrame();
      expect(scrollsSideways()).toBe(false);
    });
  }

  it("keeps the minutes stepper whole inside its popover at 390 (owner, round 6)", async () => {
    await mount(<Dashboard data={EMPTY} example="Clear my inbox" hour={9} />, PHONE);
    await userEvent.click(page.getByRole("button", { name: /How long: 25 minutes/ }));
    await expect.element(page.getByRole("textbox", { name: "Minutes" })).toBeVisible();
    await nextFrame();
    const field = one(".setup-time__field");
    const group = one(".number-field__group", field).getBoundingClientRect();
    for (const button of field.querySelectorAll("button")) {
      const rect = button.getBoundingClientRect();
      // Both buttons sit wholly inside the field: neither is clipped.
      expect(rect.left).toBeGreaterThanOrEqual(group.left - 0.5);
      expect(rect.right).toBeLessThanOrEqual(group.right + 0.5);
      expect(rect.width).toBeGreaterThan(20);
    }
    expect(group.right).toBeLessThanOrEqual(PHONE.width);
  });

  it("keeps the composer's tip on the chips' own line, never alone on the next (review)", async () => {
    await mount(<Dashboard data={EMPTY} example="Clear my inbox" hour={9} />, PHONE);
    const tip = one(".composer .info-tip").getBoundingClientRect();
    const chips = [...document.querySelectorAll(".composer .setup-chip")].map((chip) =>
      chip.getBoundingClientRect(),
    );
    const lastChip = chips.at(-1);
    expect(lastChip).toBeDefined();
    // The (i) shares a row with the last chip instead of wrapping by itself.
    expect(
      Math.abs(tip.top + tip.height / 2 - ((lastChip?.top ?? 0) + (lastChip?.height ?? 0) / 2)),
    ).toBeLessThanOrEqual(2);
  });
});

describe("the composer's menus leave the page where it was (review)", () => {
  for (const viewport of [{ width: 500, height: 700 }, PHONE, DESKTOP]) {
    for (const scrolled of [0, 60]) {
      it(`choosing a place scrolls nothing at ${viewport.width}, from ${scrolled}px down`, async () => {
        await mount(<Dashboard data={FULL} example="Clear my inbox" hour={9} />, viewport);
        window.scrollTo(0, scrolled);
        await nextFrame();
        const start = window.scrollY;
        const title = boxOf(one("#dash-title"));

        await userEvent.click(page.getByRole("button", { name: /^Where: / }));
        await userEvent.click(page.getByRole("menuitemradio", { name: /Offline/ }));
        await expect.element(page.getByRole("button", { name: "Where: Offline" })).toBeVisible();
        await expect.poll(() => document.querySelector('[role="menu"]')).toBeNull();
        await nextFrame();

        expect(window.scrollY).toBe(start);
        expect(shift(title, boxOf(one("#dash-title")))).toBeLessThanOrEqual(0.5);
        expect(document.activeElement?.getAttribute("aria-label")).toBe("Where: Offline");
      });
    }
  }
});

describe("the dashboard: no line ends on a single word", () => {
  const SELECTORS = [
    ".dash-hero__title",
    ".eri-empty__title",
    ".eri-empty__text",
    ".up-row--empty .up-row__main span",
    ".dash-streak__hint",
    ".alert__title",
    ".alert__description",
  ];

  for (const viewport of [DESKTOP, TABLET, PHONE, SMALL_PHONE]) {
    it(`at ${viewport.width}`, async () => {
      const screen = await mount(
        <Dashboard data={{ ...EMPTY, notifications: "denied" }} hour={9} />,
        viewport,
      );
      const check = () => {
        for (const selector of SELECTORS) {
          for (const block of document.querySelectorAll(selector)) {
            expect(endsOnOneWord(block), `${selector}: “${block.textContent}”`).toBe(false);
          }
        }
      };
      check();
      await screen.rerender(<Dashboard data={FULL} hour={9} />);
      await nextFrame();
      check();
    });
  }
});

describe("the app has no custom cursor (owner: landing only)", () => {
  it("leaves every control on the browser's own cursors", async () => {
    await mount(<Dashboard data={FULL} hour={9} />);
    for (const element of document.querySelectorAll("button, a, textarea, .dash")) {
      expect(getComputedStyle(element).cursor).not.toContain("url(");
    }
  });
});
