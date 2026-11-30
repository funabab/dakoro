import { describe, expect, it } from "vitest";
import { createFakeProgressStore } from "#test/progress-fakes";
import { makeSession } from "#test/progress-fixtures";
import { createProgressApi } from "~/lib/progress";
import { earnedAward } from "./catalog";
import { createDefaultAwardEngine } from "./engine";

const START = Date.UTC(2026, 10, 29, 9, 0);

function progress() {
  const store = createFakeProgressStore({ timeZone: "UTC" });
  store.setNow(START + 30 * 60_000);
  store.seedSession(makeSession(START, { id: "session-1", durationMinutes: 25 }));
  return { store, api: createProgressApi({ store, now: () => START + 30 * 60_000 }) };
}

describe("the default award engine", () => {
  it("celebrates what a finished session earned, once", async () => {
    const { api } = progress();
    const engine = createDefaultAwardEngine(api);

    const awards = await engine.session("session-1");
    const first = awards.find((award) => award.id === "first-anchor");
    expect(first).toMatchObject({
      title: "First Anchor",
      tier: "one-off",
      detail: "Your first session",
    });
    expect(awards.map((award) => award.id)).toContain("screen-time");

    // Once the screen has shown them and marked them seen, a second call
    // has nothing to celebrate.
    await engine.markSeen(awards.map((award) => award.id));
    expect(await engine.session("session-1")).toEqual([]);
  });

  it("celebrates a session's awards even when another check stored them first", async () => {
    const { api } = progress();
    // The app-open check ran as the session was saved and got there first.
    const stolen = await api.evaluateAwards({ kind: "app-open" });
    expect(stolen.celebrated.map((award) => award.awardId)).toContain("first-anchor");

    const awards = await createDefaultAwardEngine(api).session("session-1");
    expect(awards.map((award) => award.id)).toContain("first-anchor");
    expect(new Set(awards.map((award) => award.id)).size).toBe(awards.length);
  });

  it("shows unseen awards until they are marked seen", async () => {
    const { api } = progress();
    const engine = createDefaultAwardEngine(api);
    await engine.session("session-1");

    const unseen = await engine.unseen("uid-1");
    expect(unseen.map((award) => award.id)).toContain("first-anchor");

    await engine.markSeen(unseen.map((award) => award.id));
    expect(await engine.unseen("uid-1")).toEqual([]);
  });

  it("hands a session's awards to the dashboard as already celebrated", async () => {
    const { api } = progress();
    const engine = createDefaultAwardEngine(api);

    // The session screen evaluates, shows the moment, and marks exactly
    // those awards seen (SessionScreen.test.tsx proves the screen call).
    const sessionAwards = await engine.session("session-1");
    expect(sessionAwards.map((award) => award.id)).toContain("first-anchor");
    expect((await engine.unseen("uid-1")).map((award) => award.id)).toContain("first-anchor");

    await engine.markSeen(sessionAwards.map((award) => award.id));
    expect(await engine.unseen("uid-1")).toEqual([]);
  });

  it("leaves out awards being marked seen without waiting for the write", async () => {
    const { api } = progress();
    const first = createDefaultAwardEngine(api);
    await first.session("session-1");
    const unseen = await first.unseen("uid-1");
    expect(unseen.length).toBeGreaterThan(0);

    // Offline: the write behind Done never settles. Another screen's engine
    // must still answer at once, without the awards being marked.
    const offline = createDefaultAwardEngine({
      ...api,
      markAwardsSeen: () => new Promise<void>(() => {}),
    });
    void offline.markSeen(unseen.map((award) => award.id));
    const read = await Promise.race([
      createDefaultAwardEngine(api).unseen("uid-1"),
      new Promise<"hung">((resolve) => setTimeout(() => resolve("hung"), 500)),
    ]);
    expect(read).toEqual([]);
  });

  it("offers the awards again when marking them seen fails", async () => {
    const { api } = progress();
    const engine = createDefaultAwardEngine({
      ...api,
      markAwardsSeen: async () => {
        throw new Error("permission-denied");
      },
    });
    // Other ids than the test above, which leaves its marks pending for good.
    const awards = [{ id: "safe-harbour" }];
    await expect(engine.markSeen(awards.map((award) => award.id))).rejects.toThrow();
    const stolen = createDefaultAwardEngine({
      ...api,
      // This made-up record is not in the store, so the claim is stood in too.
      claimAwards: async (ids) => [...ids],
      readAwards: async () =>
        [
          {
            ...(await api.readAwards())[0],
            id: "safe-harbour",
            unseen: true,
            title: "Safe Harbour",
          },
        ] as Awaited<ReturnType<typeof api.readAwards>>,
    });
    expect((await stolen.unseen("uid-1")).map((award) => award.id)).toEqual(["safe-harbour"]);
  });

  it("does not call the store for an empty seen list", async () => {
    const { api } = progress();
    let called = 0;
    const engine = createDefaultAwardEngine({
      ...api,
      markAwardsSeen: async () => {
        called += 1;
      },
    });
    await engine.markSeen([]);
    expect(called).toBe(0);
  });
});

describe("award mapping", () => {
  it("names the tier's threshold in the detail", () => {
    expect(earnedAward("anchored", "silver")).toMatchObject({
      title: "Anchored",
      tier: "silver",
      detail: "25 sessions",
    });
    expect(earnedAward("on-a-roll", "bronze").detail).toBe("3 days in a row");
  });

  it("names the steps of a counted one-off and the fact of a plain one", () => {
    expect(earnedAward("try-them-all", null).detail).toBe("3 modes");
    expect(earnedAward("safe-harbour", null).detail).toBe("Signed in with Google");
  });

  it("falls back to plain words for an unknown id", () => {
    expect(earnedAward("not-a-real-award", null, "Mystery")).toMatchObject({
      title: "Mystery",
      tier: "one-off",
      detail: "Earned",
    });
  });
});
