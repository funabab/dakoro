import { beforeEach, describe, expect, it } from "vitest";
import {
  consumeSessionHandoff,
  readRoutineSession,
  readSessionHandoff,
  readSessionSetup,
  rememberRoutineSession,
  rememberSessionSetup,
} from "./handoff";

const SETUP = {
  goal: "Finish lesson 4",
  where: "device" as const,
  minutes: 25,
  mode: "focused" as const,
  keyNames: ["lesson 4", "course page"],
};

beforeEach(() => {
  window.sessionStorage.clear();
});

describe("the setup hand-off", () => {
  it("keeps the setup the session screen reads", () => {
    rememberSessionSetup(SETUP);
    expect(readSessionSetup()).toEqual(SETUP);
    expect(readSessionHandoff()).toEqual({ kind: "setup", setup: SETUP });
  });

  it("ignores anything that is not a session setup", () => {
    window.sessionStorage.setItem("dakoro.pending-session", JSON.stringify({ goal: 3 }));
    expect(readSessionSetup()).toBeNull();
    window.sessionStorage.setItem("dakoro.pending-session", "not json");
    expect(readSessionSetup()).toBeNull();
    expect(readSessionHandoff()).toBeNull();
  });

  it("keeps a routine join, which wins over a leftover setup", () => {
    rememberSessionSetup(SETUP);
    rememberRoutineSession({ occurrenceId: "occ-1", name: "Morning reading", setup: SETUP });
    expect(readSessionSetup()).toBeNull();
    expect(readRoutineSession()).toEqual({
      occurrenceId: "occ-1",
      name: "Morning reading",
      setup: SETUP,
    });
    expect(readSessionHandoff()).toEqual({
      kind: "routine",
      occurrenceId: "occ-1",
      name: "Morning reading",
      setup: SETUP,
    });
  });

  it("lets a composer start replace a leftover routine join", () => {
    rememberRoutineSession({ occurrenceId: "occ-1", name: "Morning reading", setup: SETUP });
    rememberSessionSetup(SETUP);
    expect(readRoutineSession()).toBeNull();
    expect(readSessionHandoff()).toEqual({ kind: "setup", setup: SETUP });
  });

  it("drops the hand-off once the session screen has taken it", () => {
    rememberSessionSetup(SETUP);
    consumeSessionHandoff();
    expect(readSessionSetup()).toBeNull();
    expect(readSessionHandoff()).toBeNull();

    rememberRoutineSession({ occurrenceId: "occ-1", name: "Morning reading", setup: SETUP });
    consumeSessionHandoff();
    expect(readRoutineSession()).toBeNull();
    expect(readSessionHandoff()).toBeNull();
  });

  it("rejects a routine hand-off without a name or occurrence", () => {
    window.sessionStorage.setItem(
      "dakoro.pending-routine",
      JSON.stringify({ occurrenceId: "", name: "", setup: SETUP }),
    );
    expect(readRoutineSession()).toBeNull();
  });
});
