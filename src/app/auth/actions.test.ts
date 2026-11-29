import { beforeEach, describe, expect, it, vi } from "vitest";
import { continueAsGuest, signInWithGoogle, signOutAccount } from "./actions";
import { describeSignInError } from "./errors";

const mocks = vi.hoisted(() => ({
  GoogleAuthProvider: vi.fn(),
  signInWithPopup: vi.fn(),
  signInAnonymously: vi.fn(),
  signOut: vi.fn(),
  clearFirestoreAccountCache: vi.fn(async () => undefined),
}));

vi.mock("firebase/auth", () => mocks);
vi.mock("~/lib/firebase", () => ({
  getFirebase: () => ({ auth: { name: "test-auth" } }),
  clearFirestoreAccountCache: mocks.clearFirestoreAccountCache,
}));

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockClear();
});

describe("signInWithGoogle", () => {
  it("opens the Google popup on the shared Firebase app", async () => {
    await signInWithGoogle();
    expect(mocks.GoogleAuthProvider).toHaveBeenCalledTimes(1);
    expect(mocks.signInWithPopup).toHaveBeenCalledWith({ name: "test-auth" }, expect.anything());
  });

  it("passes the Firebase error through to the caller", async () => {
    mocks.signInWithPopup.mockRejectedValueOnce({ code: "auth/popup-blocked" });
    await expect(signInWithGoogle()).rejects.toEqual({ code: "auth/popup-blocked" });
  });
});

describe("continueAsGuest", () => {
  it("creates an anonymous user only when called", async () => {
    await continueAsGuest();
    expect(mocks.signInAnonymously).toHaveBeenCalledWith({ name: "test-auth" });
  });
});

describe("signOutAccount", () => {
  it("signs the current account out", async () => {
    await signOutAccount();
    expect(mocks.signOut).toHaveBeenCalledWith({ name: "test-auth" });
  });

  it("clears the account's cached records after signing out", async () => {
    await signOutAccount();

    expect(mocks.clearFirestoreAccountCache).toHaveBeenCalledTimes(1);
    expect(mocks.clearFirestoreAccountCache.mock.invocationCallOrder[0]).toBeGreaterThan(
      mocks.signOut.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("keeps the sign-out even when the cache clear fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.clearFirestoreAccountCache.mockRejectedValueOnce(new Error("blocked"));

    await expect(signOutAccount()).resolves.toBeUndefined();
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("describeSignInError", () => {
  it.each([
    ["auth/popup-closed-by-user"],
    ["auth/cancelled-popup-request"],
    ["auth/user-cancelled"],
  ])("stays quiet when the user closes the popup (%s)", (code) => {
    expect(describeSignInError({ code })).toEqual({ kind: "quiet" });
  });

  it("explains a blocked popup and asks for a retry", () => {
    const problem = describeSignInError({ code: "auth/popup-blocked" });
    expect(problem.kind).toBe("blocked");
    if (problem.kind !== "quiet") expect(problem.message).toMatch(/pop-ups/i);
  });

  it("explains a network failure", () => {
    const problem = describeSignInError({ code: "auth/network-request-failed" });
    expect(problem.kind).toBe("network");
    if (problem.kind !== "quiet") expect(problem.message).toMatch(/connection/i);
  });

  it("falls back to a retry message for anything else", () => {
    const problem = describeSignInError(new Error("boom"));
    expect(problem.kind).toBe("unknown");
    if (problem.kind !== "quiet") expect(problem.message).toMatch(/try again/i);
    expect(describeSignInError(null).kind).toBe("unknown");
  });
});
