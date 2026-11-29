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
  streak: 0,
  doneToday: false,
  checkIns: [],
  today: TODAY,
  upcoming: [],
  activity: [],
  recentGoals: [],
  notifications: "off",
};

export const FULL_DASHBOARD: DashboardData = {
  name: "Tola",
  streak: 12,
  doneToday: false,
  checkIns: sampleCheckIns(126),
  today: TODAY,
  recentGoals: ["Thesis chapter 3", "Clear the inbox", "Practise guitar"],
  notifications: "granted",
  upcoming: [
    {
      id: "reading",
      name: "Evening reading",
      when: "Now",
      setup: "25 min · Relaxed · Offline",
      due: true,
      closesIn: 7,
    },
    { id: "tidy", name: "Desk tidy", when: "21:30", setup: "10 min · Relaxed · Offline" },
    {
      id: "thesis",
      name: "Thesis writing",
      when: "Tomorrow 07:00",
      setup: "50 min · Locked in · On screen",
    },
    {
      id: "inbox",
      name: "Inbox to zero",
      when: "Tomorrow 13:00",
      setup: "15 min · Focused · On screen",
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
