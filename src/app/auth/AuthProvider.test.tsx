import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthProvider";

type Listener = (user: unknown) => void;

const mocks = vi.hoisted(() => ({
  listener: null as Listener | null,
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
  vi.clearAllMocks();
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
});
