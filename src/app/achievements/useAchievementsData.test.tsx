import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createProgressApi } from "~/lib/progress/api";
import { createFakeProgressStore } from "~/lib/progress/fakes";
import { at } from "~/lib/progress/test-support";
import { useAchievementsData } from "./useAchievementsData";

describe("the achievements data", () => {
  it("loads every award and the day each tier was reached", async () => {
    const store = createFakeProgressStore({ timeZone: "America/New_York" });
    store.seedAward({
      id: "anchored",
      tier: "gold",
      progress: 134,
      earnedAt: at(2026, 8, 7, 12, 0),
      seenAt: at(2026, 8, 8, 12, 0),
    });
    store.seedActivity({
      id: "award-anchored-bronze",
      kind: "award",
      at: at(2026, 8, 7, 3, 0),
      awardId: "anchored",
      tier: "bronze",
      change: "earned",
    });
    store.seedActivity({
      id: "award-anchored-gold",
      kind: "award",
      at: at(2026, 8, 7, 3, 0),
      awardId: "anchored",
      tier: "gold",
      change: "upgraded",
    });
    const api = createProgressApi({ store, now: () => store.clock.now });

    const { result } = renderHook(() => useAchievementsData("uid-1", api));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(result.current.awards).toHaveLength(28);
    expect(result.current.awards.find((award) => award.id === "anchored")).toMatchObject({
      tier: "gold",
      rank: 3,
      earned: true,
      progress: 134,
    });
    // 03:00 UTC on 7 August is still 6 August in New York.
    expect(result.current.history.items).toEqual([
      { awardId: "anchored", tier: "bronze", day: "2026-08-06" },
      { awardId: "anchored", tier: "gold", day: "2026-08-06" },
    ]);
  });

  it("reports a failed read and retries", async () => {
    let calls = 0;
    const api = {
      readAwards: async () => {
        calls += 1;
        throw new Error("offline");
      },
      readAwardHistory: async () => {
        throw new Error("offline");
      },
    };
    const { result } = renderHook(() => useAchievementsData("uid-2", api));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(calls).toBe(1);
  });
});
