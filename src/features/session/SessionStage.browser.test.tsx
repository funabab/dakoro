import { describe, expect, it } from "vitest";
import {
  type Box,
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
} from "#test/layout";
import { buddyIntro } from "./copy";
import { ShareActions, WatchActions } from "./parts/Actions";
import { Composer } from "./parts/Composer";
import { SessionStage } from "./SessionStage";
import { SESSION_TIPS } from "./tips";
import type { SessionSetup, SessionViewProps, Turn } from "./types";

/**
 * The session stage's layout rules: Buddy's words grow upwards inside their
 * reserved room, so the title, the face, the clock and the controls never
 * move while a reply arrives; and the stage fits a phone.
 */
const SETUP: SessionSetup = {
  goal: "Pay the electricity bill, sort out the meter reading before Friday, and ask the landlord about the second meter",
  where: "device",
  minutes: 25,
  mode: "focused",
  keyNames: ["electricity bill"],
};

const base: SessionViewProps = {
  setup: SETUP,
  clock: { totalSeconds: 1500, leftSeconds: 1500, state: "ready" },
  status: "calm",
  turns: [],
  actions: <ShareActions onEnd={() => {}} onShare={() => {}} />,
};

const says = (text: string): Turn[] => [{ id: "reply", who: "buddy", text }];

const PARTS = ["title", "goal", "face", "clock", "slot"] as const;
const measure = () =>
  Object.fromEntries(PARTS.map((part) => [part, boxOf(one(`[data-part="${part}"]`))])) as Record<
    (typeof PARTS)[number],
    Box
  >;

describe("the session stage stays put while Buddy's words arrive", () => {
  for (const viewport of [DESKTOP, PHONE]) {
    it(`at ${viewport.width}`, async () => {
      const screen = await mount(<SessionStage {...base} thinking />, viewport);
      const first = measure();
      const replies = [
        "Nice plan.",
        "Nice plan. Share your whole screen and I'll start.",
        "That's a clear plan: find the bill, check the meter reading against last month's, then pay it before the reminder goes out. Share your whole screen and I'll keep you company.",
      ];
      for (const reply of replies) {
        await screen.rerender(<SessionStage {...base} turns={says(reply)} />);
        await nextFrame();
        const now = measure();
        for (const part of PARTS) {
          expect(
            shift(first[part], now[part]),
            `${part} moved for “${reply.slice(0, 24)}…”`,
          ).toBeLessThanOrEqual(0.5);
        }
      }
      // Watching: other controls in the same slot, and still nothing moved.
      await screen.rerender(
        <SessionStage
          {...base}
          actions={<WatchActions onEnd={() => {}} onOpenWindow={() => {}} />}
          clock={{ totalSeconds: 1500, leftSeconds: 1412, state: "running" }}
          turns={says("Looks like you've drifted. Still on it?")}
        />,
      );
      await nextFrame();
      const watching = measure();
      for (const part of ["title", "goal", "face", "clock"] as const) {
        expect(
          shift(first[part], watching[part]),
          `${part} moved when watching began`,
        ).toBeLessThanOrEqual(0.5);
      }
    });
  }
});

describe("Buddy's words never cover the clock (review)", () => {
  const composer = (
    <Composer
      about="your plan"
      label="Your plan"
      listening={false}
      onCancel={() => {}}
      onMic={() => {}}
      onSend={() => {}}
      onSkip={() => {}}
      onStop={() => {}}
      placeholder="Type it, or tap the mic"
      skipLabel="Skip"
      tip={SESSION_TIPS.plan}
      voice
    />
  );
  /** How far the bubble, with its tail, reaches above the clock's digits. */
  const overClock = () => {
    const clock = one('[data-part="clock"] time').getBoundingClientRect();
    const bubble = one(".ses-bubble").getBoundingClientRect();
    const tail = 8;
    return clock.bottom - (bubble.top - tail);
  };
  // Common laptop windows, the reviewer's own, a tall one and a phone.
  const WINDOWS = [
    { width: 1440, height: 783 },
    { width: 1440, height: 700 },
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1024, height: 768 },
    DESKTOP,
    PHONE,
    SMALL_PHONE,
  ];

  for (const viewport of WINDOWS) {
    it(`the longest intro sits under the clock at ${viewport.width}×${viewport.height}`, async () => {
      for (const mode of ["relaxed", "focused", "locked-in"] as const) {
        const setup = { ...SETUP, mode };
        // Its longest form: on screen, voice input, and notifications off.
        const text = buddyIntro(setup, true, true, 120);
        const screen = await mount(
          <SessionStage
            {...base}
            actions={composer}
            setup={setup}
            turns={[{ id: "hello", who: "buddy", text }]}
          />,
          viewport,
        );
        expect(overClock(), `${mode}: the bubble is over the clock`).toBeLessThanOrEqual(0);
        // And the intro fits its reserved room, so nothing below it is pushed.
        const say = one('[data-part="say"]');
        const reserve = Number.parseFloat(getComputedStyle(say).minHeight);
        expect(say.getBoundingClientRect().height).toBeLessThanOrEqual(reserve + 0.5);
        await screen.unmount();
      }
    });
  }

  it("makes the stage taller, instead of covering the clock, for words longer than the room", async () => {
    const long = `${buddyIntro(SETUP, true, true, 120)} `.repeat(2).trim();
    for (const viewport of [{ width: 1440, height: 783 }, DESKTOP, PHONE]) {
      const screen = await mount(
        <SessionStage {...base} actions={composer} turns={says(long)} />,
        viewport,
      );
      expect(overClock()).toBeLessThanOrEqual(0);
      await screen.unmount();
    }
  });
});

describe("the session stage fits a phone", () => {
  for (const viewport of [PHONE, SMALL_PHONE]) {
    it(`never scrolls sideways at ${viewport.width}, and no line ends on one word`, async () => {
      await mount(
        <SessionStage {...base} turns={says("I need your whole screen, not a window or a tab.")} />,
        viewport,
      );
      expect(scrollsSideways()).toBe(false);
      expect(endsOnOneWord(one('[data-part="say"]'))).toBe(false);
      expect(endsOnOneWord(one('[data-part="title"]'))).toBe(false);
    });
  }
});
