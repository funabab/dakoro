import {
  Award01Icon,
  Calendar03Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Forward01Icon,
  HourglassIcon,
} from "@hugeicons/core-free-icons";
import type { DashboardData } from "../dashboard/types";

const TODAY = "2026-11-29";

/** A repeatable spread of check-ins: busier lately, with a 12-day run. */
function sampleCheckIns(days: number) {
  let seed = 7;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return Array.from({ length: days }, (_, index) => {
    const daysAgo = days - 1 - index;
    if (daysAgo === 0) return 0;
    if (daysAgo <= 12) return 1 + Math.floor(next() * 2.6);
    if (daysAgo === 13) return 0;
    const chance = 0.25 + 0.5 * (index / days);
    return next() < chance ? 1 + Math.floor(next() * 3) : 0;
  });
}

export const EMPTY_DASHBOARD: DashboardData = {
  name: "Friend",
  buddyAvatar: { kind: "eri" },
  streak: 0,
  doneToday: false,
  checkIns: [],
  today: TODAY,
  upcoming: [],
  activity: [],
  recent: [],
  notifications: "off",
};

export const FULL_DASHBOARD: DashboardData = {
  name: "Tola",
  buddyAvatar: { kind: "eri" },
  streak: 12,
  doneToday: false,
  checkIns: sampleCheckIns(126),
  today: TODAY,
  recent: [
    {
      id: "r1",
      goal: "Draft the cover letter for the design role, then proofread it once out loud",
      where: "device",
      minutes: 25,
      mode: "focused",
    },
    { id: "r2", goal: "Thesis chapter 3", where: "device", minutes: 45, mode: "locked-in" },
    { id: "r3", goal: "Practise guitar", where: "offline", minutes: 15 },
  ],
  notifications: "granted",
  upcoming: [
    {
      id: "reading",
      name: "Evening reading",
      day: "2026-11-29",
      start: "19:00",
      end: "19:25",
      setup: "Relaxed · Offline",
      due: true,
      closesIn: 7,
    },
    {
      id: "tidy",
      name: "Desk tidy",
      day: "2026-11-29",
      start: "21:30",
      end: "21:40",
      setup: "Relaxed · Offline",
    },
    {
      id: "thesis",
      name: "Thesis writing",
      day: "2026-11-30",
      start: "07:00",
      end: "07:50",
      setup: "Locked in · On screen",
    },
    {
      id: "inbox",
      name: "Inbox to zero",
      day: "2026-11-30",
      start: "13:00",
      end: "13:15",
      setup: "Focused · On screen",
    },
    {
      id: "reading-2",
      name: "Evening reading",
      day: "2026-11-30",
      start: "19:00",
      end: "19:25",
      setup: "Relaxed · Offline",
    },
    {
      id: "thesis-2",
      name: "Thesis writing",
      day: "2026-12-02",
      start: "07:00",
      end: "07:50",
      setup: "Locked in · On screen",
    },
  ],
  activity: [
    {
      id: "a1",
      icon: CheckmarkCircle02Icon,
      tone: "done",
      title: "Completed “Draft the cover letter”",
      detail: "25 min · Buddy saw you finish",
      when: "Yesterday 16:42",
    },
    {
      id: "a2",
      icon: Award01Icon,
      tone: "award",
      title: "Anchored went up to silver",
      detail: "25 sessions completed",
      when: "Yesterday 16:42",
    },
    {
      id: "a3",
      icon: HourglassIcon,
      tone: "neutral",
      title: "Extended “Thesis chapter 3”",
      detail: "by 10 min",
      when: "Yesterday 08:05",
    },
    {
      id: "a4",
      icon: Clock01Icon,
      tone: "missed",
      title: "You missed Morning reading",
      when: "Fri 07:10",
    },
    {
      id: "a5",
      icon: Forward01Icon,
      tone: "neutral",
      title: "Skipped Desk tidy",
      when: "Thu 21:12",
    },
    {
      id: "a6",
      icon: Calendar03Icon,
      tone: "neutral",
      title: "Created the routine Inbox to zero",
      when: "Thu 13:30",
    },
  ],
};
