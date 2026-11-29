import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type DashboardSnapshot, EMPTY_SNAPSHOT } from "./data";
import { useDashboardData } from "./useDashboardData";

const loadDashboard = vi.fn<() => Promise<DashboardSnapshot>>();

vi.mock("./data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./data")>();
  return { ...actual, loadDashboard: () => loadDashboard() };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the dashboard's data", () => {
  it("shows the empty snapshot, not the last one, when a read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    loadDashboard.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useDashboardData("uid-1", "2026-11-29"));
    await waitFor(() => expect(loadDashboard).toHaveBeenCalledTimes(1));
    expect(result.current.snapshot).toBe(EMPTY_SNAPSHOT);
  });

  it("keeps a fresh snapshot for the same account and day", async () => {
    const snapshot: DashboardSnapshot = {
      ...EMPTY_SNAPSHOT,
      checkIns: { checkIns: [1], streak: 1, doneToday: true },
    };
    loadDashboard.mockResolvedValueOnce(snapshot);
    const { result } = renderHook(() => useDashboardData("uid-1", "2026-11-29"));
    await waitFor(() => expect(result.current.snapshot).toBe(snapshot));
  });
});
