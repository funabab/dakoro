import { describe, expect, it, vi } from "vitest";
import { createFakeProgressStore } from "#test/progress-fakes";
import { makeSession } from "#test/progress-fixtures";
import { createProgressApi } from "~/lib/progress";
import { createDefaultAwardEngine } from "./engine";

/**
 * The celebration's claim (PRD 9.14). In its own file: the engine keeps what
 * this page holds and is marking in module state, and `engine.test.ts`
 * leaves marks pending on purpose.
 */
const START = Date.UTC(2026, 10, 29, 9, 0);

describe("one celebration across tabs (review)", () => {
  const LEASE = 90_000;

  /** A store and an API whose clock the test moves. */
  function tabs() {
    const store = createFakeProgressStore({ timeZone: "UTC" });
    let now = START + 30 * 60_000;
    store.setNow(now);
    store.seedSession(makeSession(START, { id: "session-1", durationMinutes: 25 }));
    const api = createProgressApi({ store, now: () => now });
    return {
      api,
      pass(ms: number) {
        now += ms;
        store.setNow(now);
      },
    };
  }

  it("leaves out an award another tab is showing, on the dashboard and at a session's end", async () => {
    const { api } = tabs();
    await api.evaluateAwards({ kind: "app-open" });
    // Another tab's dashboard got to First Anchor first.
    expect(await api.claimAwards(["first-anchor"], "another-tab-1")).toEqual(["first-anchor"]);

    const engine = createDefaultAwardEngine(api);
    const here = (await engine.unseen("uid-1")).map((award) => award.id);
    expect(here).not.toContain("first-anchor");
    expect(here).toContain("screen-time");

    const atEnd = (await engine.session("session-1")).map((award) => award.id);
    expect(atEnd).not.toContain("first-anchor");
    // And the other tab cannot take what this one is now showing.
    expect(await api.claimAwards(["screen-time"], "another-tab-1")).toEqual([]);
  });

  it("takes an award over once the tab that held it has stopped renewing", async () => {
    const { api, pass } = tabs();
    await api.evaluateAwards({ kind: "app-open" });
    await api.claimAwards(["first-anchor"], "another-tab-1");
    const engine = createDefaultAwardEngine(api);

    pass(LEASE - 1000);
    expect((await engine.unseen("uid-1")).map((award) => award.id)).not.toContain("first-anchor");
    // The other tab was closed: nothing renewed its claim.
    pass(2000);
    expect((await engine.unseen("uid-1")).map((award) => award.id)).toContain("first-anchor");
  });

  it("never celebrates again what another tab has marked seen", async () => {
    const { api, pass } = tabs();
    await api.evaluateAwards({ kind: "app-open" });
    await api.claimAwards(["first-anchor"], "another-tab-1");
    await api.markAwardsSeen(["first-anchor"]);
    pass(LEASE * 2);
    const engine = createDefaultAwardEngine(api);
    expect((await engine.unseen("uid-1")).map((award) => award.id)).not.toContain("first-anchor");
  });

  it("shows the awards anyway when the claim fails, and asks nothing offline", async () => {
    const { api } = tabs();
    await api.evaluateAwards({ kind: "app-open" });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = createDefaultAwardEngine({
      ...api,
      claimAwards: async () => {
        throw new Error("unavailable");
      },
    });
    expect((await failing.unseen("uid-1")).map((award) => award.id)).toContain("first-anchor");

    const asked = vi.fn(api.claimAwards);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const offline = createDefaultAwardEngine({ ...api, claimAwards: asked });
    expect((await offline.unseen("uid-1")).map((award) => award.id)).toContain("first-anchor");
    expect(asked).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
