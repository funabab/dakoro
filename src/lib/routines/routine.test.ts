import { describe, expect, it } from "vitest";
import {
  type DesignRoutineDraft,
  fromDesignDraft,
  nameFromGoal,
  ROUTINE_NAME_MAX,
  type Routine,
  routineSaveInputSchema,
  toDesignDraft,
} from "./routine";
import { ALL_DAYS, type Schedule } from "./schedule";

const schedule: Schedule = {
  start: "2026-11-30",
  time: "09:00",
  unit: "day",
  every: 1,
  days: ALL_DAYS,
  monthBy: "date",
  end: { kind: "never" },
};

const draft: DesignRoutineDraft = {
  name: "Morning reading",
  goal: "Read one chapter",
  where: "device",
  minutes: 25,
  mode: "focused",
  schedule,
};

const stored: Routine = {
  id: "routine-1",
  name: draft.name,
  goal: draft.goal,
  where: "on-screen",
  mode: "focused",
  minutes: draft.minutes,
  keyNames: [],
  schedule: {
    rule: "FREQ=DAILY",
    start: "2026-11-30",
    time: "09:00",
    timeZone: "Europe/Berlin",
  },
  createdAt: Date.parse("2026-11-30T07:55:00Z"),
  updatedAt: null,
  deletedAt: null,
  pinned: null,
};

describe("the short name (PRD 9.11)", () => {
  it("settles the 40-character limit in one constant", () => {
    expect(ROUTINE_NAME_MAX).toBe(40);
    expect(
      routineSaveInputSchema.safeParse({ ...fromDesignDraft(draft), name: "a".repeat(40) }).success,
    ).toBe(true);
    expect(
      routineSaveInputSchema.safeParse({ ...fromDesignDraft(draft), name: "a".repeat(41) }).success,
    ).toBe(false);
    expect(nameFromGoal("a".repeat(50))).toBe(`${"a".repeat(40)}…`);
  });

  it("requires a mode only on screen", () => {
    expect(
      routineSaveInputSchema.safeParse({ ...fromDesignDraft(draft), mode: undefined }).success,
    ).toBe(false);
    expect(
      routineSaveInputSchema.safeParse({
        ...fromDesignDraft({ ...draft, where: "offline" }),
      }).success,
    ).toBe(true);
  });
});

describe("the design branch's editor shape (PRD 9.11)", () => {
  it("maps device to on-screen and back", () => {
    const input = fromDesignDraft(draft);
    expect(input.where).toBe("on-screen");
    expect(input.mode).toBe("focused");

    const back = toDesignDraft(stored);
    expect(back.where).toBe("device");
    expect(back.mode).toBe("focused");
    expect(back.schedule).toEqual(schedule);
  });

  it("drops the mode for an offline routine and adds none back", () => {
    const input = fromDesignDraft({ ...draft, where: "offline", mode: "relaxed" });
    expect(input.where).toBe("offline");
    expect(input.mode).toBeNull();

    const back = toDesignDraft({ ...stored, where: "offline", mode: null });
    expect(back.where).toBe("offline");
    // Nothing was stored; the editor shows the setup's default (PRD 9.6).
    expect(back.mode).toBe("relaxed");
  });
});
