import { describe, expect, it } from "vitest";
import { createFakeProgressStore } from "#test/progress-fakes";
import { at, HOUR, makeEntry, makeSession, sessionAt } from "#test/progress-fixtures";
import type { ActivityDraft } from "./activity";
import { createProgressApi } from "./api";

function setup(options: Parameters<typeof createFakeProgressStore>[0] = {}) {
  const store = createFakeProgressStore(options);
  const api = createProgressApi({ store, now: () => store.clock.now, minSessionMinutes: 10 });
  return { store, api };
}

describe("the progress API", () => {
  it("reads the check-in graph and the streak for the recorded zone", async () => {
    const { store, api } = setup({ timeZone: "America/New_York" });
    store.setNow(Date.UTC(2026, 0, 2, 3, 0)); // 1 January, 22:00 in New York
    store.seedSession(sessionAt("2026-01-01"));
    store.seedSession(sessionAt("2025-12-31"));
    const summary = await api.readCheckIns({ days: 3 });
    expect(summary.today).toBe("2026-01-01");
    expect(summary.doneToday).toBe(true);
    expect(summary.streak).toBe(2);
    expect(summary.days).toEqual([
      { day: "2025-12-30", count: 0 },
      { day: "2025-12-31", count: 1 },
      { day: "2026-01-01", count: 1 },
    ]);

    const streak = await api.readStreak();
    expect(streak).toEqual({
      current: 2,
      longest: 2,
      doneToday: true,
      today: "2026-01-01",
    });
  });

  it("uses the sessions a screen already read instead of the collection again", async () => {
    const store = createFakeProgressStore({ timeZone: "UTC" });
    const api = createProgressApi({ store, now: () => store.clock.now });
    store.seedSession(sessionAt("2026-01-01"));
    let reads = 0;
    const original = store.readSessions.bind(store);
    store.readSessions = async () => {
      reads += 1;
      return original();
    };
    const sessions = await api.readSessions();
    expect(reads).toBe(1);
    const summary = await api.readCheckIns({ sessions, today: "2026-01-01", days: 2 });
    expect(reads).toBe(1);
    expect(summary.days.find((day) => day.day === "2026-01-01")?.count).toBe(1);
  });

  it("accepts the dashboard's own today instead of reading the device clock", async () => {
    const { store, api } = setup({ timeZone: "UTC" });
    store.setNow(Date.UTC(2026, 0, 10));
    store.seedSession(sessionAt("2026-01-05"));
    const summary = await api.readCheckIns({ today: "2026-01-06", days: 2 });
    expect(summary.today).toBe("2026-01-06");
    expect(summary.streak).toBe(1);
    expect(summary.days.map((day) => day.day)).toEqual(["2026-01-05", "2026-01-06"]);
  });

  it("lists every award, locked ones included, with their progress", async () => {
    const { store, api } = setup();
    store.seedSession(sessionAt("2026-01-01", 25, { mode: "relaxed" }));
    store.seedSession(sessionAt("2026-01-02", 25, { mode: "focused" }));
    await api.evaluateAwards({ kind: "app-open" });
    const awards = await api.readAwards();
    expect(awards).toHaveLength(28);
    const tryThemAll = awards.find((award) => award.id === "try-them-all");
    expect(tryThemAll).toMatchObject({
      progress: 2,
      target: 3,
      earned: false,
      tier: null,
      steps: 3,
      unit: ["mode", "modes"],
    });
    const anchored = awards.find((award) => award.id === "anchored");
    expect(anchored).toMatchObject({ progress: 2, target: 5, earned: false });
    const firstAnchor = awards.find((award) => award.id === "first-anchor");
    expect(firstAnchor).toMatchObject({ progress: 1, earned: true, unseen: true });
  });

  it("reads every session with its goal for the activity record", async () => {
    const { store, api } = setup();
    store.seedSession(sessionAt("2026-01-01", 25, { goal: "Draft the letter" }));
    const sessions = await api.readSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ goal: "Draft the letter", outcome: "completed" });
  });

  it("reads the day each award and tier was earned, in the recorded zone", async () => {
    const { store, api } = setup({ timeZone: "America/New_York" });
    // 2 January 03:30 UTC is still 1 January in New York.
    store.setNow(at(2026, 1, 2, 3, 30));
    store.seedSession(sessionAt("2026-01-01", 25));
    await api.evaluateAwards({ kind: "app-open" });
    const history = await api.readAwardHistory();
    expect(history.timeZone).toBe("America/New_York");
    expect(history.items.find((item) => item.awardId === "first-anchor")).toEqual({
      awardId: "first-anchor",
      tier: null,
      day: "2026-01-01",
    });
    expect(history.items.every((item) => item.day === "2026-01-01")).toBe(true);
  });

  it("evaluates after a session, writes the awards and their entries once", async () => {
    const { store, api } = setup();
    store.setNow(at(2026, 1, 1, 9, 30));
    store.seedSession(sessionAt("2026-01-01", 25));
    const first = await api.evaluateAwards({ kind: "session", sessionId: "s1" });
    expect(first.celebrated.map((award) => award.awardId).sort()).toEqual([
      "first-anchor",
      "meet-buddy",
      "screen-time",
      "unbroken",
    ]);
    expect(first.celebrated.every((award) => award.change === "earned")).toBe(true);

    const entriesAfterFirst = store.activityEntries().filter((entry) => entry.kind === "award");
    expect(entriesAfterFirst).toHaveLength(4);
    expect(store.awardRecord("first-anchor")).toMatchObject({
      tier: null,
      progress: 1,
      earnedAt: at(2026, 1, 1, 9, 30),
      seenAt: null,
    });

    const second = await api.evaluateAwards({ kind: "app-open" });
    expect(second.celebrated).toEqual([]);
    expect(store.activityEntries().filter((entry) => entry.kind === "award")).toHaveLength(4);
  });

  it("earns a one-off award over a progress-only record, and celebrates it once", async () => {
    const { store, api } = setup();
    store.setNow(at(2026, 1, 4, 9, 30));
    store.seedAward({
      id: "try-them-all",
      tier: null,
      progress: 2,
      earnedAt: null,
      seenAt: null,
    });
    store.seedSession(sessionAt("2026-01-01", 25, { mode: "relaxed" }));
    store.seedSession(sessionAt("2026-01-02", 25, { mode: "focused" }));
    store.seedSession(sessionAt("2026-01-03", 25, { mode: "locked-in" }));

    const first = await api.evaluateAwards({ kind: "app-open" });
    expect(first.celebrated).toContainEqual({
      awardId: "try-them-all",
      title: "Try Them All",
      tier: null,
      change: "earned",
    });
    expect(store.awardRecord("try-them-all")).toMatchObject({
      progress: 3,
      earnedAt: at(2026, 1, 4, 9, 30),
      seenAt: null,
    });
    expect(store.activityEntries().some((entry) => entry.id === "award-try-them-all")).toBe(true);

    const second = await api.evaluateAwards({ kind: "app-open" });
    expect(second.celebrated).toEqual([]);
  });

  it("shows one unseen award at a time and marks them seen", async () => {
    const { store, api } = setup();
    store.setNow(at(2026, 1, 1, 9, 30));
    store.seedSession(sessionAt("2026-01-01", 25));
    await api.evaluateAwards({ kind: "session", sessionId: "s1" });

    const unseen = await api.readUnseenAward();
    expect(unseen).not.toBeNull();
    await api.markAwardsSeen([unseen?.awardId as string]);
    expect((await api.readUnseenAward())?.awardId).not.toBe(unseen?.awardId);

    await api.markAwardsSeen();
    expect(await api.readUnseenAward()).toBeNull();
  });

  it("upgrades an award and celebrates it again without losing the first record", async () => {
    const { store, api } = setup();
    store.setNow(at(2026, 1, 1, 9, 0));
    store.seedSession(sessionAt("2026-01-01", 25));
    store.seedSession(sessionAt("2026-01-02", 25));
    store.seedSession(sessionAt("2026-01-03", 25));
    const first = await api.evaluateAwards({ kind: "app-open" });
    expect(first.celebrated.some((award) => award.awardId === "on-a-roll")).toBe(true);
    const bronze = store.awardRecord("on-a-roll");
    expect(bronze?.tier).toBe("bronze");

    await api.markAwardsSeen();
    store.setNow(at(2026, 1, 10, 9, 0));
    for (let day = 4; day <= 7; day += 1) {
      store.seedSession(sessionAt(`2026-01-0${day}`, 25));
    }
    const upgrade = await api.evaluateAwards({ kind: "app-open" });
    expect(upgrade.celebrated).toContainEqual({
      awardId: "on-a-roll",
      title: "On a Roll",
      tier: "silver",
      change: "upgraded",
    });
    const silver = store.awardRecord("on-a-roll");
    expect(silver?.tier).toBe("silver");
    expect(silver?.earnedAt).toBe(bronze?.earnedAt);
    expect(silver?.seenAt).toBeNull();
  });

  it("logs a session once and only if its record exists", async () => {
    const { store, api } = setup();
    store.setNow(at(2026, 1, 1, 9, 30));
    const session = sessionAt("2026-01-01", 25, { routineOccurrenceId: "occ-1" });
    store.seedSession(session);

    await api.recordSessionActivity(session.id, { routineId: "routine-1" });
    await api.recordSessionActivity(session.id, { routineId: "routine-1" });
    await api.recordSessionActivity("missing");

    const entries = store.activityEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "session-completed",
      sessionId: session.id,
      minutes: 25,
      routineId: "routine-1",
      routineOccurrenceId: "occ-1",
    });
  });

  it("appends other entries with ids and never duplicates them", async () => {
    const { store, api } = setup();
    store.setNow(at(2026, 1, 1, 9, 0));
    const draft: ActivityDraft = {
      kind: "routine-skipped",
      routineId: "routine-1",
      routineName: "Morning reading",
      occurrenceId: "occ-1",
    };
    await api.appendActivity([draft]);
    const entries = store.activityEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBeTruthy();

    const deterministic: ActivityDraft = {
      id: "routine-created-r1",
      kind: "routine-created",
      routineId: "routine-1",
      routineName: "Morning reading",
    };
    await api.appendActivity([deterministic]);
    await api.appendActivity([deterministic]);
    expect(store.activityEntries()).toHaveLength(2);
  });

  it("pages the activity log newest first", async () => {
    const { store, api } = setup();
    for (let index = 0; index < 5; index += 1) {
      store.seedActivity(
        makeEntry({
          kind: "routine-changed",
          at: at(2026, 1, 1, 9, index),
          routineName: `R${index}`,
        }),
      );
    }
    const first = await api.readActivity({ limit: 2 });
    expect(first.items.map((item) => item.entry.at)).toEqual([
      at(2026, 1, 1, 9, 4),
      at(2026, 1, 1, 9, 3),
    ]);
    expect(first.nextBefore?.at).toBe(at(2026, 1, 1, 9, 3));

    if (!first.nextBefore) throw new Error("missing cursor");
    const second = await api.readActivity({ before: first.nextBefore, limit: 2 });
    expect(second.items.map((item) => item.entry.at)).toEqual([
      at(2026, 1, 1, 9, 2),
      at(2026, 1, 1, 9, 1),
    ]);
    if (!second.nextBefore) throw new Error("missing cursor");
    const third = await api.readActivity({ before: second.nextBefore, limit: 2 });
    expect(third.items).toHaveLength(1);
    expect(third.nextBefore).toBeNull();
  });
});

describe("what a finished session adds to the log (PRD 9.12)", () => {
  const START = Date.UTC(2026, 10, 29, 9, 0);

  function fresh() {
    const store = createFakeProgressStore({ timeZone: "UTC" });
    store.setNow(START + 2 * HOUR);
    return { store, api: createProgressApi({ store, now: () => START + 2 * HOUR }) };
  }

  it("logs each extension with its length, then the outcome, once", async () => {
    const { store, api } = fresh();
    store.seedSession(makeSession(START, { id: "long", extensionsMinutes: [10, 5] }));

    await api.recordSessionActivity("long");
    await api.recordSessionActivity("long");

    const log = await store.readActivity();
    expect(log.map((entry) => [entry.id, entry.kind, entry.minutes])).toEqual([
      ["extension-long-1", "session-extended", 10],
      ["extension-long-2", "session-extended", 5],
      ["session-long", "session-completed", 40],
    ]);
  });

  it("logs a session that earns nothing: interrupted or a technical issue", async () => {
    const { store, api } = fresh();
    store.seedSession(makeSession(START, { id: "cut", outcome: "interrupted" }));
    store.seedSession(
      makeSession(START + HOUR, {
        id: "broke",
        outcome: "technical-issue",
        technicalIssue: "on-device model unavailable, reload failed",
      }),
    );

    await api.recordSessionActivity("cut");
    await api.recordSessionActivity("broke");

    const log = await store.readActivity();
    expect(log.map((entry) => entry.kind)).toEqual([
      "session-interrupted",
      "session-technical-issue",
    ]);
    expect(log[1]?.issue).toBe("on-device model unavailable, reload failed");
  });

  it("adds a session the log never got, the next time awards are checked", async () => {
    const { store, api } = fresh();
    // Settled as Interrupted by another device after a crash: no tab ever
    // logged it. Completed in a tab that closed before it could log.
    store.seedSession(makeSession(START, { id: "crashed", outcome: "interrupted" }));
    store.seedSession(makeSession(START + HOUR, { id: "closed", extensionsMinutes: [10] }));

    const evaluation = await api.evaluateAwards({ kind: "app-open" });

    const log = await store.readActivity();
    expect(log.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(["session-crashed", "extension-closed-1", "session-closed"]),
    );
    // The awards were worked out from the completed log, in the same check.
    expect(evaluation.celebrated.map((award) => award.awardId)).toContain("first-anchor");
    // And a second check adds nothing more.
    const count = log.length;
    await api.evaluateAwards({ kind: "app-open" });
    expect((await store.readActivity()).filter((entry) => entry.kind !== "award")).toHaveLength(
      log.filter((entry) => entry.kind !== "award").length,
    );
    expect(count).toBeGreaterThan(0);
  });
});
