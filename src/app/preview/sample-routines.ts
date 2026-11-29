import { ALL_DAYS, type Schedule, WORK_DAYS } from "../routines/schedule";
import type { RoutineDraft, RoutineListing } from "../routines/types";

/** The preview's clock: Sunday evening, like the sample dashboard. */
export const SAMPLE_TODAY = "2026-11-29";
export const SAMPLE_NOW = `${SAMPLE_TODAY}T19:00`;

const daily: Schedule = {
  start: "2026-11-02",
  time: "18:55",
  unit: "day",
  every: 1,
  days: ALL_DAYS,
  monthBy: "date",
  end: { kind: "never" },
};

/** One routine in each state the page shows, on six different repeats. */
export const SAMPLE_ROUTINES: readonly RoutineListing[] = [
  {
    id: "r1",
    name: "Evening reading",
    goal: "Read one chapter of the book on my bedside table",
    where: "offline",
    minutes: 15,
    keyNames: [],
    schedule: daily,
    next: "Today, 18:55",
    due: true,
    closesIn: 7,
  },
  {
    id: "r2",
    name: "Desk tidy",
    goal: "Tidy my desk",
    where: "offline",
    minutes: 10,
    keyNames: [],
    schedule: { ...daily, time: "21:30", unit: "week", days: WORK_DAYS, start: "2026-11-02" },
    next: "Tomorrow, 21:30",
  },
  {
    id: "r3",
    name: "Morning reading",
    goal: "Finish lesson 4 on the course page, then write three lines on what I learned",
    where: "device",
    minutes: 25,
    mode: "focused",
    keyNames: ["lesson 4", "course page"],
    schedule: { ...daily, time: "07:00", unit: "week", days: [1, 4], start: "2026-11-02" },
    next: "Tomorrow, 07:00",
    last: { kind: "missed", label: "Missed Thu 07:00" },
  },
  {
    id: "r4",
    name: "Guitar practice",
    goal: "Practise guitar",
    where: "offline",
    minutes: 30,
    keyNames: [],
    schedule: {
      ...daily,
      time: "18:00",
      unit: "week",
      every: 2,
      days: [2, 6],
      start: "2026-11-17",
      end: { kind: "on", date: "2027-02-28" },
    },
    next: "Tue 1 Dec, 18:00",
    last: { kind: "skipped", label: "Skipped Sat 18:00" },
  },
  {
    id: "r5",
    name: "Month's budget",
    goal: "Go through the month's spending in the budget sheet and file the receipts",
    where: "device",
    minutes: 45,
    mode: "relaxed",
    keyNames: ["budget sheet", "receipts"],
    schedule: { ...daily, time: "10:00", unit: "month", monthBy: "weekday", start: "2026-10-25" },
    next: "Sun 27 Dec, 10:00",
  },
  {
    id: "r6",
    name: "Renew the domain names and check every card on file",
    goal: "Renew the domain names and check every card on file still works",
    where: "device",
    minutes: 60,
    mode: "locked-in",
    keyNames: ["domain names", "billing"],
    schedule: { ...daily, time: "09:00", unit: "year", start: "2026-01-12" },
    next: "Tue 12 Jan, 09:00",
  },
];

/** What a new routine starts from: the user's session defaults, daily from today. */
export const NEW_ROUTINE: Omit<RoutineDraft, "name" | "goal"> = {
  where: "device",
  minutes: 25,
  mode: "relaxed",
  schedule: { ...daily, start: SAMPLE_TODAY, time: "07:00" },
};
