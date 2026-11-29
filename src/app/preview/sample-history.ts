import { AWARDS } from "../achievements/catalog";
import { type AwardStates, isEarned, tierNeeds } from "../achievements/progress";
import type { LogEntry, SessionRecord } from "../activity/log";
import { rowText } from "../activity/log";
import type { AwardTier } from "../awards/AwardBadge";
import type { ActivityEntry } from "../dashboard/types";
import { FULL_DASHBOARD } from "./sample-dashboard";

/**
 * A sample activity log and the awards it earned, built from the
 * dashboard's sample check-ins so the graph, the log and the badges tell
 * one story: every completed session in the log is a square on the graph.
 * The newest days are written by hand to show every kind of entry
 * (PRD 9.12); older days are filled in from the counts.
 */

const TODAY = FULL_DASHBOARD.today;
const COUNTS = FULL_DASHBOARD.checkIns;
const DAY_MS = 86_400_000;

function dayAgo(ago: number) {
  return new Date(new Date(`${TODAY}T00:00:00Z`).getTime() - ago * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

type Draft = Omit<SessionRecord, "start" | "end" | "extensions" | "outcome">;

const POOL: readonly Draft[] = [
  {
    goal: "Thesis chapter 3",
    where: "device",
    mode: "locked-in",
    minutes: 45,
    routine: "Thesis writing",
  },
  {
    goal: "Inbox to zero",
    where: "device",
    mode: "focused",
    minutes: 15,
    routine: "Inbox to zero",
  },
  { goal: "Evening reading", where: "offline", minutes: 25, routine: "Evening reading" },
  { goal: "Finish lesson 4 on the course page", where: "device", mode: "focused", minutes: 25 },
  { goal: "Practise guitar", where: "offline", minutes: 15 },
  { goal: "Review the pull requests from the team", where: "device", mode: "relaxed", minutes: 30 },
  { goal: "Write up the interview notes", where: "device", mode: "focused", minutes: 60 },
  { goal: "Tidy the desk and file the receipts", where: "offline", minutes: 10 },
];

const SUMMARIES = [
  "Stayed in the document the whole time and reached the end of the section.",
  "Worked through the list with one short detour to messages.",
  "On the course page throughout; the lesson's last exercise was submitted.",
  "Mostly on task, with two short stretches on other tabs.",
];

const SLOTS = ["07:00", "11:05", "14:20", "16:40"] as const;

function clock(start: string, minutes: number) {
  const [h = 0, m = 0] = start.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function completed(draft: Draft, start: string, pick: number): SessionRecord {
  const onScreen = draft.where === "device";
  const byBuddy = onScreen && pick % 4 !== 3;
  return {
    ...draft,
    start,
    end: clock(start, draft.minutes),
    extensions: [],
    outcome: "completed",
    by: byBuddy ? "buddy" : "you",
    verdict: onScreen ? (byBuddy ? "done" : "unclear") : undefined,
    summary: onScreen ? SUMMARIES[pick % SUMMARIES.length] : undefined,
  };
}

const COVER = "Draft the cover letter for the design role, then proofread it once out loud";

/** Today back to Friday, by hand: one of every kind. */
function recent(): LogEntry[] {
  const [today, yesterday, friday] = [dayAgo(0), dayAgo(1), dayAgo(2)];
  const cover: SessionRecord = {
    goal: COVER,
    where: "device",
    mode: "focused",
    minutes: 25,
    start: "16:17",
    end: "16:52",
    extensions: [10],
    outcome: "completed",
    by: "buddy",
    verdict: "done",
    summary:
      "Wrote the letter in the document, then read it through from the top. Two short detours to the job advert.",
  };
  const thesis = POOL[0] as Draft;
  return [
    {
      id: "h-tech",
      day: today,
      time: "13:02",
      kind: "session",
      session: {
        goal: "Edit the podcast intro",
        where: "device",
        mode: "focused",
        minutes: 30,
        start: "12:48",
        end: "13:02",
        extensions: [],
        outcome: "technical",
        issue: "Buddy's AI stopped responding and couldn't be restarted.",
      },
    },
    {
      id: "h-int",
      day: today,
      time: "09:46",
      kind: "session",
      session: {
        goal: "Read chapter 5 of the methods book",
        where: "offline",
        minutes: 25,
        start: "09:15",
        end: "09:46",
        extensions: [],
        outcome: "interrupted",
      },
    },
    {
      id: "h-chg",
      day: today,
      time: "08:15",
      kind: "routine",
      change: "changed",
      routine: "Thesis writing",
    },
    {
      id: "h-aw",
      day: yesterday,
      time: "16:52",
      kind: "award",
      award: "second-wind",
      title: "Second Wind",
      tier: "bronze",
      upgraded: false,
      fact: "Bronze · finished a session after more time",
    },
    { id: "h-cover", day: yesterday, time: "16:52", kind: "session", session: cover },
    { id: "h-ext", day: yesterday, time: "16:42", kind: "extended", by: 10, session: cover },
    { id: "h-miss", day: yesterday, time: "07:10", kind: "missed", routine: "Morning reading" },
    { id: "h-skip", day: friday, time: "21:12", kind: "skipped", routine: "Desk tidy" },
    {
      id: "h-read",
      day: friday,
      time: "19:25",
      kind: "session",
      session: completed(POOL[2] as Draft, "19:00", 1),
    },
    {
      id: "h-not",
      day: friday,
      time: "15:35",
      kind: "session",
      session: {
        ...thesis,
        start: "14:50",
        end: "15:35",
        extensions: [],
        outcome: "not-completed",
        verdict: "not-done",
        summary:
          "The chapter was open for the first 20 minutes. After that the screen was mostly video and messages.",
      },
    },
    {
      id: "h-inbox",
      day: friday,
      time: "13:15",
      kind: "session",
      session: completed(POOL[1] as Draft, "13:00", 3),
    },
    {
      id: "h-thesis",
      day: friday,
      time: "07:45",
      kind: "session",
      session: completed(thesis, "07:00", 0),
    },
    {
      id: "h-del",
      day: friday,
      time: "06:58",
      kind: "routine",
      change: "deleted",
      routine: "Sunday planning",
    },
  ];
}

const HAND_DAYS = 3;

interface Built {
  log: LogEntry[];
  states: AwardStates;
  since: string;
}

function build(): Built {
  const older: LogEntry[][] = [];
  const reached: Record<string, string[]> = {};
  const earned: Record<string, string> = {};
  const awardEntries = new Map<string, LogEntry[]>();
  let sessions = 0;
  let activeDays = 0;
  let first = "";

  function award(day: string, id: string, tier: AwardTier, fact: string) {
    const def = AWARDS.find((item) => item.id === id);
    if (!def) return;
    if (tier === "one-off") earned[id] = day;
    else reached[id] = [...(reached[id] ?? []), day];
    const list = awardEntries.get(day) ?? [];
    list.push({
      id: `aw-${id}-${tier}`,
      day,
      time: "",
      kind: "award",
      award: id,
      title: def.title,
      tier,
      upgraded: tier !== "one-off" && tier !== "bronze",
      fact,
    });
    awardEntries.set(day, list);
  }

  // Oldest day first, so running totals know when each tier was reached.
  for (let ago = COUNTS.length - 1; ago >= 0; ago--) {
    const day = dayAgo(ago);
    const count = COUNTS[COUNTS.length - 1 - ago] ?? 0;
    const entries: LogEntry[] = [];
    const before = sessions;
    for (let n = 0; n < count; n++) {
      const pick = ago * 3 + n;
      const start = SLOTS[n] ?? "20:10";
      const session = completed(POOL[pick % POOL.length] as Draft, start, pick);
      entries.push({ id: `s-${ago}-${n}`, day, time: session.end, kind: "session", session });
    }
    sessions += count;
    if (count > 0) {
      activeDays += 1;
      if (!first) first = day;
    }
    if (ago % 11 === 5)
      entries.push({
        id: `m-${ago}`,
        day,
        time: "07:10",
        kind: "missed",
        routine: "Morning reading",
      });
    if (ago % 9 === 4)
      entries.push({ id: `k-${ago}`, day, time: "21:12", kind: "skipped", routine: "Desk tidy" });
    if (activeDays === 1 && count > 0) {
      award(day, "first-anchor", "one-off", "Your first completed session");
      award(day, "meet-buddy", "one-off", "You named Buddy");
      award(day, "screen-time", "one-off", "Your first on-screen session");
      award(day, "safe-harbour", "one-off", "Signed in with Google");
    }
    if (activeDays === 2 && count > 0)
      award(day, "off-the-grid", "one-off", "Your first offline session");
    if (activeDays === 4 && count > 0) {
      entries.push({
        id: "r-created",
        day,
        time: "18:30",
        kind: "routine",
        change: "created",
        routine: "Evening reading",
      });
      award(day, "creature-of-habit", "one-off", "Your first routine");
    }
    if (activeDays === 9 && count > 0)
      award(day, "try-them-all", "one-off", "A session in every mode");
    if (activeDays === 14 && count > 0) award(day, "long-haul", "one-off", "A 60 minute session");
    for (const [index, target] of [5, 25, 100].entries()) {
      if (before < target && sessions >= target) {
        award(
          day,
          "anchored",
          (["bronze", "silver", "gold"] as const)[index] ?? "gold",
          `${target} sessions completed`,
        );
      }
    }
    for (const [index, target] of [10, 50].entries()) {
      if (count > 0 && activeDays === target) {
        award(day, "show-up", index === 0 ? "bronze" : "silver", `${target} check-in days`);
      }
    }
    older.push(entries);
  }

  // Awards whose counts the sample doesn't model: placed on a check-in day.
  const active = older.flatMap((entries) =>
    entries.some((e) => e.kind === "session") ? [entries[0]?.day ?? ""] : [],
  );
  const on = (nth: number) => active[Math.min(nth, active.length) - 1] ?? TODAY;
  const hand: Record<string, readonly number[]> = {
    "deep-water": [8, 31],
    "buddy-noticed": [12, 52],
    "double-shift": [3, 6],
    "on-a-roll": [5, 19],
    "weekend-warrior": [6, 30],
    "right-on-time": [10, 44],
    "never-miss": [16],
    "routine-builder": [9, 27],
    unbroken: [7],
    "back-on-track": [15],
    "hands-on": [13, 47],
  };
  const tiers = ["bronze", "silver", "gold"] as const;
  for (const [id, days] of Object.entries(hand)) {
    const def = AWARDS.find((item) => item.id === id);
    for (const [index, nth] of days.entries()) {
      award(on(nth), id, tiers[index] ?? "gold", def ? tierNeeds(def, index) : "");
    }
  }
  reached["second-wind"] = [dayAgo(1)];

  const values: Record<string, number> = {
    anchored: sessions,
    "deep-water": 61,
    "buddy-noticed": 74,
    "double-shift": 3,
    "on-a-roll": 12,
    "show-up": activeDays,
    "weekend-warrior": 5,
    "right-on-time": 27,
    "never-miss": 8,
    "routine-builder": 4,
    "locked-in": 3,
    unbroken: 6,
    "back-on-track": 22,
    "second-wind": 1,
    "hands-on": 31,
  };
  const states: Record<string, { value?: number; earned?: string; reached?: string[] }> = {};
  for (const def of AWARDS) {
    states[def.id] = { value: values[def.id], earned: earned[def.id], reached: reached[def.id] };
  }
  const others = AWARDS.filter(
    (def) => def.id !== "badge-collector" && isEarned(def, states[def.id]),
  );
  states["badge-collector"] = {
    value: others.length,
    reached: [on(8), on(40)].slice(0, others.length >= 15 ? 2 : 1),
  };

  // Newest first; the hand-written days replace the newest generated ones.
  const generated = older
    .map((entries) => {
      const day = entries[0]?.day;
      const last = entries.filter((e) => e.kind === "session").at(-1)?.time ?? "09:00";
      const awards = (day ? (awardEntries.get(day) ?? []) : []).map((e) => ({ ...e, time: last }));
      return [...awards.reverse(), ...entries.sort((a, b) => b.time.localeCompare(a.time))];
    })
    .reverse()
    .slice(HAND_DAYS)
    .flat();
  return { log: [...recent(), ...generated], states, since: first };
}

const BUILT = build();

export const SAMPLE_LOG: readonly LogEntry[] = BUILT.log;
export const SAMPLE_AWARDS: AwardStates = BUILT.states;
export const SAMPLE_TODAY = TODAY;

/** "2 September 2026": the day the sample log begins. */
export const SAMPLE_SINCE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(`${BUILT.since}T00:00:00Z`));

/** The log's newest entries in the dashboard card's shape, so both pages agree. */
export function recentActivity(count: number): ActivityEntry[] {
  return SAMPLE_LOG.slice(0, count).map((entry) => {
    const ago = entry.day === dayAgo(0) ? "Today" : entry.day === dayAgo(1) ? "Yesterday" : "Fri";
    return { id: entry.id, ...rowText(entry), when: `${ago} ${entry.time}` };
  });
}
