import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "./SettingsPage";
import { SETTINGS_SECTIONS, type SettingsSection } from "./types";
import { useSaveStatus } from "./useSaveStatus";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const fails = (): Promise<void> => Promise.reject(new Error("offline"));
const saves = (): Promise<void> => Promise.resolve();

describe("what Settings says about saving", () => {
  it("ties a failed save to its section, and a retry that works clears it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useSaveStatus());
    const write = vi.fn(fails);

    await act(async () => result.current.track("sessions", write));
    expect(result.current.save).toBe("failed");
    expect(result.current.failedIn).toBe("sessions");

    // The retry sends the same write again; still failing, it stays.
    await act(async () => result.current.retry());
    expect(write).toHaveBeenCalledTimes(2);
    expect(result.current.failedIn).toBe("sessions");

    write.mockImplementation(saves);
    await act(async () => result.current.retry());
    expect(write).toHaveBeenCalledTimes(3);
    expect(result.current.save).toBe("saved");
    expect(result.current.failedIn).toBeUndefined();
  });

  it("clears the failure when a later save goes through, in any section", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useSaveStatus());
    await act(async () => result.current.track("sessions", fails));
    expect(result.current.save).toBe("failed");

    await act(async () => result.current.track("appearance", saves));
    expect(result.current.save).toBe("saved");
    expect(result.current.failedIn).toBeUndefined();
    // And there is nothing left to retry.
    const before = result.current.save;
    await act(async () => result.current.retry());
    expect(result.current.save).toBe(before);
  });

  it("clears it when the time zone change, which is awaited elsewhere, goes through", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useSaveStatus());
    await act(async () => result.current.track("buddy", fails));
    act(() => result.current.markSaved());
    expect(result.current.save).toBe("saved");
    expect(result.current.failedIn).toBeUndefined();
  });

  it("lets the tick fade but never the failure", async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { result } = renderHook(() => useSaveStatus());
      await act(async () => result.current.track("appearance", saves));
      expect(result.current.save).toBe("saved");
      // A failure right after must not be wiped by the tick's timer.
      await act(async () => result.current.track("appearance", fails));
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(result.current.save).toBe("failed");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the settings page with a failed save", () => {
  const sections = Object.fromEntries(
    SETTINGS_SECTIONS.map((id) => [id, <p key={id}>{`section ${id}`}</p>]),
  ) as Record<SettingsSection, React.ReactNode>;

  it("says so only on the section whose setting failed", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <SettingsPage
        failedIn="sessions"
        initial="sessions"
        onRetry={onRetry}
        save="failed"
        sections={sections}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Settings" });
    expect(screen.getByText("Couldn't save")).toBeInTheDocument();

    for (const name of ["Appearance", "You and Buddy", "Account and data"]) {
      await user.click(screen.getByRole("button", { name }));
      expect(screen.queryByText("Couldn't save")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    }
    expect(nav).toBeInTheDocument();

    // Back on its own section it is still there, with its retry.
    await user.click(screen.getByRole("button", { name: "Session defaults" }));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
