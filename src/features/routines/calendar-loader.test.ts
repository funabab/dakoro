import { describe, expect, it } from "vitest";
import { createCalendarLoader } from "./calendar-loader";

function chunk(): typeof import("./calendar") {
  return {
    downloadRoutineCalendar: () => undefined,
    openRoutineGoogleCalendar: () => undefined,
    routineCalendarFile: () => "",
    routineGoogleCalendarUrl: () => "",
  };
}

describe("the calendar chunk's loader", () => {
  it("imports once, however many actions ask for it", async () => {
    let imports = 0;
    const loadCalendar = createCalendarLoader(async () => {
      imports += 1;
      return chunk();
    });
    const first = loadCalendar();
    expect(loadCalendar()).toBe(first);
    await first;
    expect(imports).toBe(1);
  });

  it("forgets a failed load, so coming back online can try again", async () => {
    let imports = 0;
    const loadCalendar = createCalendarLoader(async () => {
      imports += 1;
      if (imports === 1) throw new Error("offline");
      return chunk();
    });
    await expect(loadCalendar()).rejects.toThrow("offline");
    await expect(loadCalendar()).resolves.toBeTruthy();
    expect(imports).toBe(2);
  });
});
