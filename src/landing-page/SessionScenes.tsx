import {
  Button,
  Card,
  Chip,
  Input,
  Label,
  Slider,
  Spinner,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { Emoji, type EmojiName } from "../design-system/Emoji";
import { BuddyAvatar } from "./BuddyAvatar";

/**
 * The three product moments from "How a session goes", built from real
 * HeroUI components in the Dakoro design system and driven by one number,
 * `t` (0 → 1), so the same scene can be scrubbed by scroll on desktop or
 * played once on phones. Everything here follows PRD 9.4–9.7: the setup
 * questions, mode, "Watching for" line, Buddy's picture-in-picture window
 * (avatar, timer, emoji, End), the nudge, and the end-of-session check.
 *
 * Scenes are demonstrations, so they are inert and hidden from assistive
 * tech; the step text beside them carries the meaning.
 */

const GOAL = "Pay the electricity bill";
/** A friendly-looking example avatar (round eyes, smile) for the demo scenes. */
const BUDDY_SEED = "Kind";
const BUDDY_AVATAR = { kind: "dicebear", style: "bottts-neutral", seed: BUDDY_SEED } as const;
const POP = { type: "spring", stiffness: 420, damping: 24 } as const;

function SceneShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={`relative select-none ${className ?? ""}`} inert>
      {children}
    </div>
  );
}

function ramp(t: number, from: number, to: number) {
  return Math.min(1, Math.max(0, (t - from) / (to - from)));
}

/* ---------------- Step 1: setup ---------------- */

const MODES = ["Relaxed", "Focused", "Locked in"] as const;

export function SetupScene({ t }: { t: number }) {
  const typed = GOAL.slice(0, Math.round(ramp(t, 0.04, 0.36) * GOAL.length));
  const watching = t > 0.42;
  const minutes = Math.round(15 + ramp(t, 0.5, 0.64) * 10);
  const mode = t > 0.72 ? "Focused" : "Relaxed";
  const summary = t > 0.86;

  return (
    <SceneShell className="w-full max-w-[30rem]">
      <Card className="w-full p-4 sm:p-6">
        <Card.Header className="flex-row items-center justify-between gap-4">
          <Card.Title>New session</Card.Title>
          <Chip color="accent" size="sm" variant="soft">
            On screen
          </Chip>
        </Card.Header>
        <Card.Content className="grid gap-4">
          <TextField value={typed}>
            <Label>What are you trying to get done?</Label>
            <Input fullWidth placeholder="Say it or type it" readOnly />
          </TextField>
          <p
            className="text-small flex min-h-[1.5rem] items-center gap-2 text-[var(--muted)] transition-opacity duration-300"
            style={{ opacity: watching ? 1 : 0 }}
          >
            <span className="font-bold">Watching for:</span> electricity bill · billing page
          </p>
          <div className="grid gap-4">
            <span className="text-small font-bold">Where is the task?</span>
            <ToggleButtonGroup selectedKeys={["device"]} selectionMode="single" size="sm">
              <ToggleButton id="device">On this device</ToggleButton>
              <ToggleButton id="offline">Offline</ToggleButton>
            </ToggleButtonGroup>
          </div>
          <Slider maxValue={60} minValue={5} step={5} value={minutes}>
            <Label>How long?</Label>
            <Slider.Output>{`${minutes} min`}</Slider.Output>
            <Slider.Track>
              <Slider.Fill />
              <Slider.Thumb />
            </Slider.Track>
          </Slider>
          <div className="grid gap-4">
            <span className="text-small font-bold">How watchful should Buddy be?</span>
            <div className="flex flex-wrap gap-2">
              {MODES.map((m) => (
                <Chip
                  className="transition-colors"
                  color={m === mode ? "accent" : "default"}
                  key={m}
                  variant={m === mode ? "primary" : "secondary"}
                >
                  {m}
                </Chip>
              ))}
            </div>
          </div>
          <Button className="justify-self-start" data-hovered={t > 0.9 || undefined}>
            Start session
          </Button>
        </Card.Content>
      </Card>
      <AnimatePresence>
        {summary ? (
          <motion.div
            animate={{ opacity: 1, scale: 1, rotate: 3 }}
            className="deco-example-card deco-dither-shadow absolute right-1 -bottom-16 bg-[var(--surface)] px-4 py-3 font-bold max-sm:max-w-[calc(100%_-_1rem)] sm:-right-10 sm:-bottom-8"
            exit={{ opacity: 0, scale: 0.9 }}
            initial={{ opacity: 0, scale: 0.6, rotate: -6 }}
            transition={POP}
          >
            Pay the electricity bill · 25 min · Focused
          </motion.div>
        ) : null}
      </AnimatePresence>
    </SceneShell>
  );
}

/* ---------------- Step 2: work ---------------- */

/**
 * Explicit scroll ranges for step 2 (fractions of the step's ~200vh):
 * the bill holds, the drift lands, each emoji holds, and the nudge holds
 * ~36vh before Buddy returns to the bill. Round 2, item 5.
 */
const EMOJI_STAGES = [
  { at: 0, name: "calm" },
  { at: 0.4, name: "curious" },
  { at: 0.52, name: "thinking" },
  { at: 0.62, name: "talking" },
  { at: 0.8, name: "calm" },
] as const satisfies readonly { at: number; name: EmojiName }[];

function stageAt(t: number) {
  let current: (typeof EMOJI_STAGES)[number] = EMOJI_STAGES[0];
  for (const stage of EMOJI_STAGES) {
    if (t >= stage.at) {
      current = stage;
    }
  }
  return current;
}

function formatTimer(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function BrowserTab({ title, active }: { title: string; active: boolean }) {
  return (
    <span
      className={`text-small flex h-8 min-w-0 items-center gap-2 rounded-t-[10px] px-3 font-bold transition-colors ${
        active ? "bg-[var(--background)] text-[var(--foreground)]" : "text-[var(--muted)]"
      }`}
    >
      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-current opacity-60" />
      <span className="truncate">{title}</span>
    </span>
  );
}

export function WorkScene({ t }: { t: number }) {
  const drifted = t > 0.3 && t < 0.8;
  const stage = stageAt(t);
  const nudge = stage.name === "talking";
  // 25:00 session; the scene covers about six minutes of it.
  const remaining = 25 * 60 - 48 - t * 6 * 60;

  return (
    <SceneShell className="w-full max-w-[38rem] pr-6 pb-16 sm:pr-16">
      <div className="mock-browser">
        {/* Phones: two equal, truncating tab columns so the mock's
            min-content never pushes the scene wider than the screen
            (the PiP card and nudge bubble hang off this shell). */}
        <div className="flex items-end gap-1 bg-[var(--surface-secondary)] px-3 pt-2 max-sm:grid max-sm:grid-cols-[repeat(2,minmax(0,1fr))]">
          <BrowserTab active={!drifted} title="Your electricity bill" />
          <BrowserTab active={drifted} title="Just one more video" />
        </div>
        <div className="relative aspect-[16/10] bg-[var(--background)]" data-testid="video-frame">
          <div
            className="absolute inset-0 grid content-start gap-4 p-6 transition-opacity duration-300"
            style={{ opacity: drifted ? 0 : 1 }}
          >
            <span className="font-display text-h3 font-bold">Your electricity bill</span>
            <span className="text-small text-[var(--muted)]">November · account ending 4821</span>
            <span className="font-display text-h1 font-bold">£48.20</span>
            <span className="h-3 w-2/3 rounded-full bg-[var(--surface-tertiary)]" />
            <span className="h-3 w-1/2 rounded-full bg-[var(--surface-tertiary)]" />
            <span className="rounded-control-md mt-2 inline-flex h-10 w-32 items-center justify-center bg-[var(--secondary)] font-bold text-[var(--secondary-foreground)]">
              Pay now
            </span>
          </div>
          <div
            className="absolute inset-0 grid place-items-center bg-[var(--surface-tertiary)] transition-opacity duration-300"
            style={{ opacity: drifted ? 1 : 0 }}
          >
            {/* The triangle's ink spans x 8–20.1 in a 24-wide viewBox
                (ink centre 14.03, measured via path.getBBox), so the glyph
                shifts left by (14.03 − 12) / 24 ≈ 8.5% of its own width to
                read optically centred in the circle. Percent, not px, so it
                holds at any render size. */}
            <span
              className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--foreground)] text-[var(--background)]"
              data-testid="play-button"
            >
              <svg
                aria-hidden="true"
                className="h-7 w-7 -translate-x-[8.5%]"
                data-testid="play-glyph"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M8 5.6v12.8c0 .8.9 1.3 1.6.9l10-6.4c.6-.4.6-1.3 0-1.7l-10-6.4C8.9 4.3 8 4.8 8 5.6z" />
              </svg>
            </span>
          </div>
        </div>
      </div>

      {/* Buddy's picture-in-picture window, floating in the screen's corner. */}
      <Card className="absolute right-0 bottom-0 w-52 p-4 sm:w-60">
        <Card.Content className="grid gap-4">
          <div className="flex items-center gap-3">
            <BuddyAvatar avatar={BUDDY_AVATAR} />
            <span className="font-bold">Buddy</span>
            <motion.span
              animate={{ scale: [0.6, 1.15, 1] }}
              className="ms-auto inline-flex"
              data-testid="buddy-emoji"
              key={stage.name + stage.at}
              transition={{ duration: 0.35 }}
            >
              <Emoji name={stage.name} size={24} />
            </motion.span>
          </div>
          <div className="flex items-end justify-between">
            <span className="font-display text-h2 leading-none font-bold tabular-nums">
              {formatTimer(remaining)}
            </span>
            <Button size="sm" variant="secondary">
              End
            </Button>
          </div>
        </Card.Content>
      </Card>

      <AnimatePresence>
        {nudge ? (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="deco-bubble deco-dither-shadow absolute right-0 -bottom-20 max-w-[13rem] bg-[var(--surface)] px-4 py-3 font-bold sm:bottom-44 sm:max-w-[16rem]"
            data-testid="nudge-bubble"
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            initial={{ opacity: 0, scale: 0.6, y: 16 }}
            style={{ transformOrigin: "85% 100%" }}
            transition={POP}
          >
            Still with me? The bill tab&apos;s waiting.
          </motion.div>
        ) : null}
      </AnimatePresence>
    </SceneShell>
  );
}

/* ---------------- Step 3: end ---------------- */

function BuddyLine({ children }: { children: ReactNode }) {
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="flex items-end gap-4"
      initial={{ opacity: 0, y: 12 }}
      transition={POP}
    >
      <BuddyAvatar avatar={BUDDY_AVATAR} />
      <div className="deco-bubble bg-[var(--surface)] px-4 py-3 font-bold">{children}</div>
    </motion.div>
  );
}

export function EndScene({ t }: { t: number }) {
  const asking = t > 0.2;
  const answered = t > 0.48;
  const done = t > 0.6;
  const streak = t > 0.74;

  return (
    <SceneShell className="w-full max-w-[30rem]">
      <Card className="w-full p-4 sm:p-6">
        <Card.Header className="flex-row items-center justify-between gap-4">
          <Card.Title>Time&apos;s up</Card.Title>
          <span className="text-small text-[var(--muted)] tabular-nums">25:00</span>
        </Card.Header>
        <Card.Content className="grid min-h-[16rem] content-start gap-4">
          {asking ? (
            <BuddyLine>Did you finish?</BuddyLine>
          ) : (
            <BuddyLine>
              <span className="inline-flex items-center gap-2">
                <Spinner color="current" size="sm" /> Checking how it went…
              </span>
            </BuddyLine>
          )}
          {asking && !answered ? (
            <motion.div
              animate={{ opacity: 1 }}
              className="flex gap-2 ps-14"
              initial={{ opacity: 0 }}
            >
              <Button data-pressed={t > 0.42 || undefined}>Yes</Button>
              <Button variant="secondary">No</Button>
            </motion.div>
          ) : null}
          {answered ? (
            <motion.div
              animate={{ opacity: 1, x: 0 }}
              className="justify-self-end rounded-[16px_12px_4px_16px] bg-[var(--accent)] px-4 py-2 font-bold text-[var(--accent-foreground)]"
              initial={{ opacity: 0, x: 16 }}
              transition={POP}
            >
              Yes
            </motion.div>
          ) : null}
          <AnimatePresence>
            {done ? (
              <motion.div
                animate={{ opacity: 1, scale: 1, rotate: -2 }}
                className="deco-example-card deco-dither-shadow text-body-l flex flex-wrap items-center gap-x-2 gap-y-2 justify-self-start bg-[var(--surface)] px-4 py-3 font-bold"
                initial={{ opacity: 0, scale: 0.7, rotate: 4 }}
                transition={POP}
              >
                <Chip color="success" variant="primary">
                  Done
                </Chip>
                <span>paid the electricity bill</span>
                <motion.span
                  animate={streak ? { scale: [0.6, 1.12, 1], opacity: 1 } : { opacity: 0 }}
                  className="inline-flex"
                  initial={{ opacity: 0 }}
                  transition={{ duration: 0.4 }}
                >
                  <Chip color="warning" variant="soft">
                    <Emoji className="inline" name="fire" size={18} /> streak 4 days
                  </Chip>
                </motion.span>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </Card.Content>
      </Card>
    </SceneShell>
  );
}
