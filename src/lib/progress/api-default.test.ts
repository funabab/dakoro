import { describe, expect, it, vi } from "vitest";

vi.mock("./firestore-progress", async () => {
  const { createFakeProgressStore } = await import("#test/progress-fakes");
  return {
    createFirestoreProgressStore: () => createFakeProgressStore({ timeZone: "UTC" }),
  };
});

import { defaultProgressApi, readCheckIns } from "./api";

describe("the default progress API", () => {
  it("takes the trusted clock from every call, not only the first", async () => {
    const first = defaultProgressApi({ now: () => Date.UTC(2026, 0, 1) });
    expect((await first.readCheckIns()).today).toBe("2026-01-01");

    // The app start hands over the trusted clock after the first read. It
    // must apply from here on: the old singleton silently kept the first one.
    const second = defaultProgressApi({ now: () => Date.UTC(2027, 0, 1) });
    expect((await second.readCheckIns()).today).toBe("2027-01-01");

    // The top-level dashboard seam takes the latest options too.
    expect((await readCheckIns()).today).toBe("2027-01-01");
  });
});
