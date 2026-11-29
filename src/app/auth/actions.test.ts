import { beforeEach, describe, expect, it, vi } from "vitest";
import { continueAsGuest, signInWithGoogle, signOutAccount, upgradeGuestToGoogle } from "./actions";
import { describeSignInError } from "./errors";

const mocks = vi.hoisted(() => {
  const GoogleAuthProvider = Object.assign(vi.fn(), {
    credentialFromError: vi.fn(),
  });
  const auth = {
    name: "test-auth",
    currentUser: { uid: "guest-1", isAnonymous: true } as {
      uid: string;
      isAnonymous: boolean;
    } | null,
  };
  return {
    GoogleAuthProvider,
    auth,
    linkWithPopup: vi.fn(),
    signInWithPopup: vi.fn(),
    signInAnonymously: vi.fn(),
    signOut: vi.fn(),
    clearFirestoreAccountCache: vi.fn(async () => undefined),
    reloadApp: vi.fn(),
  };
});

vi.mock("firebase/auth", () => mocks);
vi.mock("~/lib/firebase", () => ({
  getFirebase: () => ({ auth: mocks.auth }),
  clearFirestoreAccountCache: mocks.clearFirestoreAccountCache,
}));
vi.mock("./reload", () => ({ reloadApp: mocks.reloadApp }));

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    if (typeof mock === "function" && "mockClear" in mock) mock.mockClear();
  }
  mocks.GoogleAuthProvider.credentialFromError.mockReset();
  mocks.auth.currentUser = { uid: "guest-1", isAnonymous: true };
});

describe("signInWithGoogle", () => {
  it("opens the Google popup on the shared Firebase app", async () => {
    await signInWithGoogle();
    expect(mocks.GoogleAuthProvider).toHaveBeenCalledTimes(1);
    expect(mocks.signInWithPopup).toHaveBeenCalledWith(mocks.auth, expect.anything());
  });

  it("passes the Firebase error through to the caller", async () => {
    mocks.signInWithPopup.mockRejectedValueOnce({ code: "auth/popup-blocked" });
    await expect(signInWithGoogle()).rejects.toEqual({ code: "auth/popup-blocked" });
  });
});

describe("upgradeGuestToGoogle", () => {
  it("links the Google credential to the anonymous user and reloads", async () => {
    mocks.linkWithPopup.mockResolvedValueOnce(undefined);

    await expect(upgradeGuestToGoogle()).resolves.toEqual({ kind: "linked" });

    expect(mocks.linkWithPopup).toHaveBeenCalledWith(mocks.auth.currentUser, expect.anything());
    expect(mocks.reloadApp).toHaveBeenCalledTimes(1);
  });

  it("returns the credential of a Google account that already exists", async () => {
    const credential = { providerId: "google.com", signInMethod: "google.com" };
    const error = {
      code: "auth/credential-already-in-use",
      customData: { email: "ada@example.com" },
    };
    mocks.linkWithPopup.mockRejectedValueOnce(error);
    mocks.GoogleAuthProvider.credentialFromError.mockReturnValueOnce(credential);

    await expect(upgradeGuestToGoogle()).resolves.toEqual({
      kind: "existing-account",
      credential,
      email: "ada@example.com",
    });
    expect(mocks.GoogleAuthProvider.credentialFromError).toHaveBeenCalledWith(error);
    // Nothing has changed yet: the warning comes before the deletion.
    expect(mocks.reloadApp).not.toHaveBeenCalled();
  });

  it("treats email-already-in-use as an existing account", async () => {
    const credential = { providerId: "google.com", signInMethod: "google.com" };
    mocks.linkWithPopup.mockRejectedValueOnce({ code: "auth/email-already-in-use" });
    mocks.GoogleAuthProvider.credentialFromError.mockReturnValueOnce(credential);

    await expect(upgradeGuestToGoogle()).resolves.toMatchObject({
      kind: "existing-account",
      credential,
      email: null,
    });
  });

  it("rethrows a popup failure for the caller to describe", async () => {
    mocks.linkWithPopup.mockRejectedValueOnce({ code: "auth/popup-blocked" });
    await expect(upgradeGuestToGoogle()).rejects.toEqual({ code: "auth/popup-blocked" });
    expect(mocks.reloadApp).not.toHaveBeenCalled();
  });

  it("passes an existing account without a credential on as an error", async () => {
    mocks.linkWithPopup.mockRejectedValueOnce({ code: "auth/credential-already-in-use" });
    mocks.GoogleAuthProvider.credentialFromError.mockReturnValueOnce(null);
    await expect(upgradeGuestToGoogle()).rejects.toEqual({
      code: "auth/credential-already-in-use",
    });
  });

  it("refuses to link a user who isn't a guest", async () => {
    mocks.auth.currentUser = { uid: "google-1", isAnonymous: false };
    await expect(upgradeGuestToGoogle()).rejects.toThrow(/guest/i);
    expect(mocks.linkWithPopup).not.toHaveBeenCalled();
  });

  it("refuses to link without a signed-in user", async () => {
    mocks.auth.currentUser = null;
    await expect(upgradeGuestToGoogle()).rejects.toThrow(/guest/i);
  });
});

describe("continueAsGuest", () => {
  it("creates an anonymous user only when called", async () => {
    await continueAsGuest();
    expect(mocks.signInAnonymously).toHaveBeenCalledWith(mocks.auth);
  });
});

describe("signOutAccount", () => {
  it("signs the current account out", async () => {
    await signOutAccount();
    expect(mocks.signOut).toHaveBeenCalledWith(mocks.auth);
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
