import { TZDate } from "@date-fns/tz";
import ICAL from "ical.js";
import { RRule } from "rrule";
import { describe, expect, it } from "vitest";
import { createFakeRoutineApi } from "#test/routines-fakes";
import { buildIcs, calendarFileName, escapeIcsText, googleCalendarUrl } from "./calendar";
import { occurrencesIn, ruleStarts } from "./occurrences";
import type { Routine } from "./routine";
import { ALL_DAYS, type StoredSchedule } from "./schedule";

const weekly: StoredSchedule = {
  rule: "FREQ=WEEKLY;BYDAY=MO,TH",
  start: "2026-11-30",
  time: "07:00",
  timeZone: "Europe/Berlin",
};

const event = {
  id: "routine-1",
  name: "Morning reading",
  goal: "Read one chapter of my book",
  minutes: 25,
  schedule: weekly,
};

/** Unfold an ICS file into its content lines, as RFC 5545 3.1 describes. */
function contentLines(ics: string): string[] {
  const lines: string[] = [];
  for (const line of ics.split("\r\n")) {
    if (/^[ \t]/.test(line) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines.filter((line) => line !== "");
}

function property(lines: readonly string[], name: string): string {
  const line = lines.find((candidate) => candidate.split(/[;:]/)[0] === name);
  return line?.slice(line.indexOf(":") + 1) ?? "";
}

/** Only the VEVENT's lines: a VTIMEZONE has DTSTART and RRULE properties too. */
function eventLines(ics: string): string[] {
  const lines = contentLines(ics);
  const start = lines.indexOf("BEGIN:VEVENT");
  const end = lines.indexOf("END:VEVENT", start);
  return lines.slice(start, end + 1);
}

/** A property parameter on the first line of that name, e.g. DTSTART;TZID=…. */
function parameter(lines: readonly string[], name: string, parameterName: string): string {
  const line = lines.find((candidate) => candidate.split(/[;:]/)[0] === name);
  if (!line) return "";
  const match = line.match(new RegExp(`;${parameterName}=([^;:]+)`));
  return match?.[1] ?? "";
}

/**
 * Expand the event's occurrences as a calendar app would: through ical.js,
 * which reads the embedded VTIMEZONE and applies its daylight saving changes.
 */
function expand(ics: string): number[] {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  const vevent = calendar.getFirstSubcomponent("vevent");
  if (!vevent) throw new Error("The calendar file has no event.");
  const iterator = new ICAL.Event(vevent).iterator();
  const starts: number[] = [];
  for (let next = iterator.next(); next; next = iterator.next()) {
    starts.push(next.toJSDate().getTime());
  }
  return starts;
}

describe("the ICS file (PRD 9.11)", () => {
  const ics = buildIcs(event);

  it("is one RFC 5545 calendar with one event and its zone", () => {
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(/[^\r]\n/.test(ics)).toBe(false);
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
    expect(ics.match(/END:VTIMEZONE/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(1);
    const lines = contentLines(ics);
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines.at(-1)).toBe("END:VCALENDAR");
    // The VTIMEZONE is a top-level component, before the event.
    expect(lines.indexOf("BEGIN:VTIMEZONE")).toBeLessThan(lines.indexOf("BEGIN:VEVENT"));
    expect(lines.indexOf("END:VTIMEZONE")).toBeGreaterThan(lines.indexOf("BEGIN:VTIMEZONE"));
    expect(property(lines, "VERSION")).toBe("2.0");
    expect(property(lines, "PRODID")).toContain("Dakoro");
    expect(property(lines, "UID")).toBe("routine-1@dakoro.app");
    // DTSTAMP is a UTC date-time: a "Z" suffix and nothing else.
    expect(property(lines, "DTSTAMP")).toMatch(/^\d{8}T\d{6}Z$/);
    // No content line may exceed 75 octets before the CRLF (3.1).
    for (const line of lines) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("repeats every Monday and Thursday at 07:00 in the recorded zone", () => {
    const lines = eventLines(ics);
    expect(property(lines, "DTSTART")).toBe("20261130T070000");
    expect(parameter(lines, "DTSTART", "TZID")).toBe("Europe/Berlin");
    expect(property(lines, "RRULE")).toBe("FREQ=WEEKLY;BYDAY=MO,TH");
    expect(property(lines, "DURATION")).toBe("PT25M");
    expect(contentLines(ics).find((line) => line.startsWith("X-WR-TIMEZONE"))).toBeUndefined();
    expect(lines).toContain("SUMMARY:Morning reading");
  });

  it("reminds at the start time", () => {
    const lines = contentLines(ics);
    expect(property(lines, "ACTION")).toBe("DISPLAY");
    expect(property(lines, "TRIGGER")).toBe("PT0S");
    expect(lines).toContain("DESCRIPTION:Morning reading");
    // The alarm sits inside the event, before it ends.
    const alarm = lines.indexOf("BEGIN:VALARM");
    expect(alarm).toBeGreaterThan(lines.indexOf("BEGIN:VEVENT"));
    expect(alarm).toBeLessThan(lines.indexOf("END:VEVENT"));
  });

  it("parses back to the same weekly rule", () => {
    const lines = eventLines(ics);
    const dtstart = property(lines, "DTSTART");
    const rule = RRule.fromString(`DTSTART:${dtstart}Z\nRRULE:${property(lines, "RRULE")}`);
    const starts = rule.all((_, index) => index < 4).map((date) => date.toISOString());
    expect(starts).toEqual([
      "2026-11-30T07:00:00.000Z", // Monday
      "2026-12-03T07:00:00.000Z", // Thursday
      "2026-12-07T07:00:00.000Z",
      "2026-12-10T07:00:00.000Z",
    ]);
  });

  it("escapes the routine's name for a TEXT value", () => {
    expect(escapeIcsText("Read, write; rest\\\nnow")).toBe("Read\\, write\\; rest\\\\\\nnow");
    const named = buildIcs({ ...event, name: "Read, write; rest" });
    expect(named).toContain("SUMMARY:Read\\, write\\; rest");
  });

  it("works for a monthly rule on a weekday", () => {
    const monthly = buildIcs({
      ...event,
      schedule: { ...weekly, rule: "FREQ=MONTHLY;BYDAY=-1SU", start: "2026-11-29" },
    });
    expect(monthly).toContain("RRULE:FREQ=MONTHLY;BYDAY=-1SU");
    expect(monthly).toContain("DTSTART;TZID=Europe/Berlin:20261129T070000");
  });
});

describe("the embedded VTIMEZONE (TECH-STACK 8)", () => {
  it("defines the zone DTSTART names, with offsets a parser can read", () => {
    const lines = contentLines(buildIcs(event));
    const tzid = property(lines, "TZID");
    expect(tzid).toBe("Europe/Berlin");
    expect(parameter(eventLines(buildIcs(event)), "DTSTART", "TZID")).toBe(tzid);

    const observances = lines.filter(
      (line) => line === "BEGIN:STANDARD" || line === "BEGIN:DAYLIGHT",
    );
    expect(observances.length).toBeGreaterThan(0);
    // Each observance carries the three required properties (RFC 5545 3.6.5).
    for (const [index, line] of lines.entries()) {
      if (line !== "BEGIN:STANDARD" && line !== "BEGIN:DAYLIGHT") continue;
      const body = lines.slice(index, lines.indexOf(`END:${line.slice(6)}`, index));
      for (const required of ["DTSTART", "TZOFFSETFROM", "TZOFFSETTO"]) {
        expect(body.some((candidate) => candidate.startsWith(`${required}:`))).toBe(true);
      }
    }

    const calendar = new ICAL.Component(ICAL.parse(buildIcs(event)));
    const vtimezone = calendar.getFirstSubcomponent("vtimezone");
    if (!vtimezone) throw new Error("expected a VTIMEZONE");
    expect(new ICAL.Timezone(vtimezone).tzid).toBe("Europe/Berlin");
  });

  it("keeps 07:00 across the Berlin fall-back", () => {
    const schedule: StoredSchedule = {
      rule: "FREQ=DAILY;UNTIL=20261026T235959Z",
      start: "2026-10-23",
      time: "07:00",
      timeZone: "Europe/Berlin",
    };
    const routine: Routine = {
      id: "routine-1",
      name: event.name,
      goal: "Read one chapter",
      where: "on-screen",
      mode: "focused",
      minutes: 25,
      keyNames: [],
      schedule,
      createdAt: Date.parse("2026-10-01T00:00:00Z"),
      updatedAt: null,
      deletedAt: null,
      pinned: null,
    };
    const expected = occurrencesIn(
      routine,
      { from: Date.parse("2026-10-22T00:00:00Z"), to: Date.parse("2026-10-27T00:00:00Z") },
      { now: Date.parse("2026-10-22T00:00:00Z"), joinWindowMinutes: 10 },
    ).map((occurrence) => occurrence.start);
    expect(expand(buildIcs({ ...event, schedule }))).toEqual(expected);
  });

  it("keeps a 19:00 routine's last evening west of UTC", () => {
    // Thu 10 Dec 19:00 in Los Angeles is 03:00 UTC on the 11th. The old
    // wall-clock UNTIL of 23:59:59Z dropped it (RFC 5545 3.3.10).
    const losAngeles: StoredSchedule = {
      rule: "FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20261210T235959Z",
      start: "2026-11-30",
      time: "19:00",
      timeZone: "America/Los_Angeles",
    };
    const expected = ruleStarts(losAngeles, {
      from: Date.parse("2026-11-30T00:00:00Z"),
      to: Date.parse("2026-12-12T00:00:00Z"),
    });
    expect(expand(buildIcs({ ...event, schedule: losAngeles }))).toEqual(expected);
    expect(expected.at(-1)).toBe(Date.parse("2026-12-11T03:00:00Z"));
  });

  it("does not add a day east of UTC on the end date", () => {
    // Thu 10 Dec 07:00 in Sydney is 20:00 UTC on the 9th. A UTC end of day
    // would let a 07:00 event on the 11th through.
    const sydney: StoredSchedule = {
      rule: "FREQ=DAILY;UNTIL=20261210T235959Z",
      start: "2026-12-10",
      time: "07:00",
      timeZone: "Australia/Sydney",
    };
    expect(expand(buildIcs({ ...event, schedule: sydney }))).toEqual([
      Date.parse("2026-12-09T20:00:00Z"),
    ]);
  });
});

describe("the first real occurrence (PRD 9.11)", () => {
  // The editor seeds `start` with the day the routine is created. A Mon/Thu
  // routine created on Sunday must not carry a Sunday DTSTART (RFC 5545
  // 3.8.5.3), or every calendar adds an event Dakoro does not have.
  const sunday: StoredSchedule = {
    rule: "FREQ=WEEKLY;BYDAY=MO,TH",
    start: "2026-11-29",
    time: "07:00",
    timeZone: "Europe/Berlin",
  };

  function calendarStarts(schedule: StoredSchedule): number[] {
    const lines = eventLines(buildIcs({ ...event, schedule }));
    const dtstart = property(lines, "DTSTART");
    const rule = RRule.fromString(`DTSTART:${dtstart}Z\nRRULE:${property(lines, "RRULE")}`);
    return rule
      .all()
      .map((wall) =>
        new TZDate(
          wall.getUTCFullYear(),
          wall.getUTCMonth(),
          wall.getUTCDate(),
          wall.getUTCHours(),
          wall.getUTCMinutes(),
          schedule.timeZone,
        ).getTime(),
      );
  }

  it("starts on Monday for a Mon/Thu routine created on Sunday", () => {
    const ics = buildIcs({ ...event, schedule: sunday });
    expect(property(eventLines(ics), "DTSTART")).toBe("20261130T070000");

    const url = new URL(googleCalendarUrl({ ...event, schedule: sunday }));
    expect(url.searchParams.get("dates")).toBe("20261130T070000/20261130T072500");
  });

  it("counts the same occurrences as Dakoro when the rule ends after N", () => {
    const counted: StoredSchedule = { ...sunday, rule: "FREQ=WEEKLY;BYDAY=MO,TH;COUNT=4" };
    const from = Date.parse("2026-11-29T00:00:00Z");
    const to = Date.parse("2027-01-31T23:59:59Z");
    const dakoro = ruleStarts(counted, { from, to });

    expect(calendarStarts(counted)).toEqual(dakoro);
    expect(dakoro).toHaveLength(4);
  });

  it("counts the three times the user asked for from the creation", async () => {
    const now = Date.parse("2026-11-30T08:05:00Z"); // 09:05 Berlin
    const api = createFakeRoutineApi({ now: () => now, timeZone: "Europe/Berlin" });
    const saved = await api.saveRoutine({
      goal: "Read one chapter",
      where: "on-screen",
      mode: "focused",
      minutes: 25,
      schedule: {
        start: "2026-11-30",
        time: "09:00",
        unit: "day",
        every: 1,
        days: ALL_DAYS,
        monthBy: "date",
        end: { kind: "after", count: 3 },
      },
    });
    const ics = buildIcs({
      id: saved.id,
      name: saved.name,
      minutes: saved.minutes,
      schedule: saved.schedule,
    });
    const dakoro = occurrencesIn(
      saved,
      { from: saved.createdAt, to: Date.parse("2026-12-10T00:00:00Z") },
      { now: saved.createdAt, joinWindowMinutes: 10 },
    ).map((occurrence) => occurrence.start);

    expect(dakoro).toHaveLength(3);
    expect(expand(ics)).toEqual(dakoro);
  });
});

describe("the Google Calendar link (PRD 9.11)", () => {
  it("fills in the event, the repeat and the user's zone", () => {
    const url = new URL(googleCalendarUrl(event));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Morning reading");
    expect(url.searchParams.get("dates")).toBe("20261130T070000/20261130T072500");
    expect(url.searchParams.get("recur")).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,TH");
    expect(url.searchParams.get("ctz")).toBe("Europe/Berlin");
  });

  it("sends the same UTC UNTIL as the ICS file", () => {
    const losAngeles: StoredSchedule = {
      rule: "FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20261210T235959Z",
      start: "2026-11-30",
      time: "19:00",
      timeZone: "America/Los_Angeles",
    };
    const url = new URL(googleCalendarUrl({ ...event, schedule: losAngeles }));
    expect(url.searchParams.get("recur")).toContain("UNTIL=20261211T030000Z");
    expect(url.searchParams.get("ctz")).toBe("America/Los_Angeles");
  });
});

describe("the calendar file's name", () => {
  it("keeps the routine's name, readable and safe", () => {
    expect(calendarFileName("Morning reading")).toBe("Morning-reading.ics");
    expect(calendarFileName("Read: chapters 1/2?")).toBe("Read-chapters-1-2.ics");
    expect(calendarFileName("  ")).toBe("routine.ics");
  });
});
