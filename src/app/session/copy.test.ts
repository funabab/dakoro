import { describe, expect, it } from "vitest";
import { buddyIntro } from "./copy";
import type { SessionSetup } from "./types";

const DEVICE: SessionSetup = {
  goal: "Pay the electricity bill",
  where: "device",
  minutes: 25,
  mode: "focused",
  keyNames: ["electricity bill"],
};

const OFFLINE: SessionSetup = {
  goal: "Cook dinner",
  where: "offline",
  minutes: 25,
  keyNames: [],
};

const PRIVACY =
  "I read your screen on this computer. Screenshots never leave it; only a short text note of what I saw goes to check the session at the end.";

describe("Buddy's intro", () => {
  it("says exactly what leaves the computer", () => {
    const line = buddyIntro(DEVICE, true, false, 120);
    expect(line).toContain(PRIVACY);
    expect(line).not.toContain("nothing leaves it");
  });

  it("uses the configured Focused nudge time", () => {
    expect(buddyIntro(DEVICE, true, false, 90)).toContain("after 90 seconds off task");
    expect(buddyIntro(DEVICE, true, false, 120)).toContain("after 2 minutes off task");
    expect(buddyIntro(DEVICE, true, false, 60)).toContain("after 1 minute off task");
    expect(buddyIntro(DEVICE, true, false, 1)).toContain("after 1 second off task");
  });

  it("does not claim to read the screen in an offline session", () => {
    expect(buddyIntro(OFFLINE, true, false, 120)).not.toContain("Screenshots");
    expect(buddyIntro(OFFLINE, true, false, 120)).toContain("not watching anything");
  });
});
