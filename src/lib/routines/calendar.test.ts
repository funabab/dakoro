import { TZDate } from "@date-fns/tz";
import { RRule } from "rrule";
import { describe, expect, it } from "vitest";
import { buildIcs, calendarFileName, escapeIcsText, googleCalendarUrl } from "./calendar";
import { ruleStarts } from "./occurrences";
import type { StoredSchedule } from "./schedule";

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

describe("the ICS file (PRD 9.11)", () => {
  const ics = buildIcs(event);

  it("is one RFC 5545 calendar with one event", () => {
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(/[^\r]\n/.test(ics)).toBe(false);
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(1);
    const lines = contentLines(ics);
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines.at(-1)).toBe("END:VCALENDAR");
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

  it("repeats every Monday and Thursday at 07:00 as local time", () => {
    const lines = contentLines(ics);
    expect(property(lines, "DTSTART")).toBe("20261130T070000");
    expect(property(lines, "RRULE")).toBe("FREQ=WEEKLY;BYDAY=MO,TH");
    expect(property(lines, "DURATION")).toBe("PT25M");
    expect(property(lines, "X-WR-TIMEZONE")).toBe("Europe/Berlin");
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
    const lines = contentLines(ics);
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
    expect(monthly).toContain("DTSTART:20261129T070000");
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
    const lines = contentLines(buildIcs({ ...event, schedule }));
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
    expect(property(contentLines(ics), "DTSTART")).toBe("20261130T070000");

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
});

describe("the calendar file's name", () => {
  it("keeps the routine's name, readable and safe", () => {
    expect(calendarFileName("Morning reading")).toBe("Morning-reading.ics");
    expect(calendarFileName("Read: chapters 1/2?")).toBe("Read-chapters-1-2.ics");
    expect(calendarFileName("  ")).toBe("routine.ics");
  });
});
