import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DashboardSnapshot, DashboardSources } from "./data";
import { useDashboardData } from "./useDashboardData";

const loadDashboard =
  vi.fn<(uid: string, sources: DashboardSources) => Promise<DashboardSnapshot>>();

vi.mock("./data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./data")>();
  return {
    ...actual,
    loadDashboard: (uid: string, sources: DashboardSources) => loadDashboard(uid, sources),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  loadDashboard.mockReset();
});

const NOW = Date.UTC(2026, 10, 29, 12, 0);

/** Sources that are never read: `loadDashboard` itself is the stand-in. */
const sources = { now: () => NOW, timeZone: "UTC" } as unknown as DashboardSources;

const SNAPSHOT: DashboardSnapshot = {
  today: "2026-11-29",
  recent: [],
  upcoming: [],
  activity: [],
  checkIns: { checkIns: [1], streak: 1, doneToday: true },
  awards: [],
};

function options(uid: string | null, whenOpened: () => Promise<unknown> = async () => undefined) {
  return { uid, timeZone: "UTC", sources, whenOpened };
}

describe("the dashboard's data", () => {
  it("is loading until the first read lands, then ready", async () => {
    loadDashboard.mockResolvedValueOnce(SNAPSHOT);
    const { result } = renderHook(() => useDashboardData(options("uid-1")));
    expect(result.current.status).toBe("loading");
    // Today is known before anything is read, from the trusted clock.
    expect(result.current.snapshot.today).toBe("2026-11-29");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.snapshot).toBe(SNAPSHOT);
  });

  it("waits for the app-open checks, so awards they earned are in the read", async () => {
    let opened!: () => void;
    const whenOpened = () =>
      new Promise<void>((resolve) => {
        opened = resolve;
      });
    loadDashboard.mockResolvedValueOnce(SNAPSHOT);
    const { result } = renderHook(() => useDashboardData(options("uid-1", whenOpened)));
    await Promise.resolve();
    expect(loadDashboard).not.toHaveBeenCalled();

    opened();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(loadDashboard).toHaveBeenCalledTimes(1);
  });

  it("still reads when the app-open checks fail", async () => {
    loadDashboard.mockResolvedValueOnce(SNAPSHOT);
    const failing = async () => {
      throw new Error("offline");
    };
    const { result } = renderHook(() => useDashboardData(options("uid-1", failing)));
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("says the read failed, shows nothing stale, and reads again on a retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    loadDashboard.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useDashboardData(options("uid-1")));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.snapshot.checkIns.streak).toBe(0);

    loadDashboard.mockResolvedValueOnce(SNAPSHOT);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.snapshot).toBe(SNAPSHOT);
  });

  it("keeps what is on screen while a later read runs", async () => {
    loadDashboard.mockResolvedValueOnce(SNAPSHOT);
    const { result } = renderHook(() => useDashboardData(options("uid-1")));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    const next = { ...SNAPSHOT, checkIns: { checkIns: [2], streak: 2, doneToday: true } };
    loadDashboard.mockResolvedValueOnce(next);
    act(() => result.current.reload());
    // No flash back to loading: a skip or a new award check refreshes in place.
    expect(result.current.status).toBe("ready");
    expect(result.current.snapshot).toBe(SNAPSHOT);
    await waitFor(() => expect(result.current.snapshot).toBe(next));
  });

  it("never shows one account's numbers to another", async () => {
    loadDashboard.mockResolvedValueOnce(SNAPSHOT);
    const { result, rerender } = renderHook(({ uid }) => useDashboardData(options(uid)), {
      initialProps: { uid: "uid-1" as string | null },
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    loadDashboard.mockReturnValueOnce(new Promise(() => undefined));
    rerender({ uid: "uid-2" });
    expect(result.current.status).toBe("loading");
    expect(result.current.snapshot.checkIns.streak).toBe(0);
  });
});
