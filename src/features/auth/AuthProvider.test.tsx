import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, USER_RECORD_RETRY_MS, useAuth } from "./AuthProvider";

type Listener = (user: unknown) => void;

const mocks = vi.hoisted(() => ({
  listener: null as Listener | null,
  ensureUserRecord: vi.fn(() => Promise.resolve()),
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, listener: Listener) => {
    mocks.listener = listener;
    return () => {
      mocks.listener = null;
    };
  },
}));
vi.mock("~/lib/firebase", () => ({ getFirebase: () => ({ auth: {} }) }));
vi.mock("./user-record", () => ({ ensureUserRecord: mocks.ensureUserRecord }));
vi.mock("./actions", () => ({
  signInWithGoogle: vi.fn(),
  continueAsGuest: vi.fn(),
  signOutAccount: vi.fn(),
}));

function Probe() {
  const { state, user } = useAuth();
  return (
    <p>
      {state}:{user?.uid ?? "none"}
    </p>
  );
}

function signInAs(user: unknown) {
  act(() => mocks.listener?.(user));
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  mocks.ensureUserRecord.mockReset();
  mocks.ensureUserRecord.mockImplementation(() => Promise.resolve());
});

describe("AuthProvider", () => {
  it("starts loading, then maps anonymous and Google users", () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(screen.getByText("loading:none")).toBeInTheDocument();

    signInAs({
      uid: "guest-1",
      isAnonymous: true,
      displayName: null,
      email: null,
      photoURL: null,
    });
    expect(screen.getByText("guest:guest-1")).toBeInTheDocument();

    signInAs({
      uid: "google-1",
      isAnonymous: false,
      displayName: "Ada",
      email: "ada@example.com",
      photoURL: "https://example.com/ada.png",
    });
    expect(screen.getByText("google:google-1")).toBeInTheDocument();
  });

  it("creates the user record once per signed-in user", () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    const guest = {
      uid: "guest-1",
      isAnonymous: true,
      displayName: null,
      email: null,
      photoURL: null,
    };
    signInAs(guest);
    signInAs(guest);

    expect(mocks.ensureUserRecord).toHaveBeenCalledTimes(1);
    expect(mocks.ensureUserRecord).toHaveBeenCalledWith("guest-1");
  });

  it("returns to signed-out when Firebase reports null", () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    signInAs({
      uid: "google-1",
      isAnonymous: false,
      displayName: null,
      email: null,
      photoURL: null,
    });
    signInAs(null);

    expect(screen.getByText("signed-out:none")).toBeInTheDocument();
  });

  it("keeps working when the user record write fails", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.ensureUserRecord.mockRejectedValueOnce(new Error("offline"));

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    signInAs({ uid: "guest-1", isAnonymous: true, displayName: null, email: null, photoURL: null });

    expect(screen.getByText("guest:guest-1")).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("retries a failed user-record write once later in the session", async () => {
    vi.useFakeTimers();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.ensureUserRecord.mockRejectedValueOnce(new Error("offline"));

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    signInAs({ uid: "guest-1", isAnonymous: true, displayName: null, email: null, photoURL: null });
    expect(mocks.ensureUserRecord).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(USER_RECORD_RETRY_MS);
    });

    expect(mocks.ensureUserRecord).toHaveBeenCalledTimes(2);
    expect(mocks.ensureUserRecord).toHaveBeenLastCalledWith("guest-1");
    error.mockRestore();
  });

  it("marks the uid done only after the write succeeds", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.ensureUserRecord.mockRejectedValue(new Error("offline"));

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    const guest = {
      uid: "guest-1",
      isAnonymous: true,
      displayName: null,
      email: null,
      photoURL: null,
    };
    signInAs(guest);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(USER_RECORD_RETRY_MS);
    });
    expect(mocks.ensureUserRecord).toHaveBeenCalledTimes(2);

    // The one retry failed too: no more attempts, and a fresh auth event for
    // the same uid doesn't start a third.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(USER_RECORD_RETRY_MS * 10);
    });
    signInAs(guest);
    expect(mocks.ensureUserRecord).toHaveBeenCalledTimes(2);
  });
});
