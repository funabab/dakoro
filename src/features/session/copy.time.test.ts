import { describe, expect, it } from "vitest";
import { continueShareLine, timeLeftClock, timeLeftWords } from "./copy";

describe("the time left, as Buddy says it", () => {
  it("is the real time, never rounded up to a whole minute", () => {
    expect(timeLeftWords(4 * 60_000 + 26_000)).toBe("4 minutes and 26 seconds");
    expect(timeLeftWords(5 * 60_000)).toBe("5 minutes");
    expect(timeLeftWords(60_000)).toBe("1 minute");
    expect(timeLeftWords(61_000)).toBe("1 minute and 1 second");
    expect(timeLeftWords(40_900)).toBe("40 seconds");
    expect(timeLeftWords(-5)).toBe("0 seconds");
  });

  it("matches the clock on the Continue button", () => {
    expect(timeLeftClock(4 * 60_000 + 26_000)).toBe("4:26");
    expect(timeLeftClock(5 * 60_000)).toBe("5:00");
    expect(timeLeftClock(9_400)).toBe("0:09");
  });

  it("is what Buddy picks back up with after Continue", () => {
    expect(continueShareLine(timeLeftWords(266_000))).toBe(
      "Share your whole screen again and we'll pick up with 4 minutes and 26 seconds left.",
    );
  });
});
