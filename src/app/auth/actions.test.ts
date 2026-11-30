import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  continueAsGuest,
  signInWithGoogle,
  signOutAccount,
  switchToExistingAccount,
  upgradeGuestToGoogle,
} from "./actions";
import { describeSignInError, GUEST_DELETE_PARTIAL, GUEST_SIGN_IN_AFTER_DELETE } from "./errors";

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
    deleteUser: vi.fn(),
    linkWithPopup: vi.fn(),
    signInWithCredential: vi.fn(),
    signInWithPopup: vi.fn(),
    signInAnonymously: vi.fn(),
    signOut: vi.fn(),
    clearFirestoreAccountCache: vi.fn(async () => undefined),
    deleteUserRecords: vi.fn(async () => undefined),
    reloadApp: vi.fn(),
  };
});

vi.mock("firebase/auth", () => mocks);
vi.mock("~/lib/firebase", () => ({
  getFirebase: () => ({ auth: mocks.auth }),
  clearFirestoreAccountCache: mocks.clearFirestoreAccountCache,
}));
vi.mock("./delete-user-data", () => ({ deleteUserRecords: mocks.deleteUserRecords }));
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
    const credential = {
      providerId: "google.com",
      signInMethod: "google.com",
      toJSON: () => ({}),
    };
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
    const credential = {
      providerId: "google.com",
      signInMethod: "google.com",
      toJSON: () => ({}),
    };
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

describe("switchToExistingAccount", () => {
  const credential = {
    providerId: "google.com",
    signInMethod: "google.com",
    toJSON: () => ({}),
  };

  it("deletes the guest's records and clears the cache before signing in, then reloads", async () => {
    await switchToExistingAccount(credential);

    expect(mocks.deleteUserRecords).toHaveBeenCalledWith("guest-1");
    expect(mocks.signInWithCredential).toHaveBeenCalledWith(mocks.auth, credential);
    expect(mocks.reloadApp).toHaveBeenCalledTimes(1);

    const order = [
      mocks.deleteUserRecords.mock.invocationCallOrder[0],
      mocks.clearFirestoreAccountCache.mock.invocationCallOrder[0],
      mocks.signInWithCredential.mock.invocationCallOrder[0],
      mocks.reloadApp.mock.invocationCallOrder[0],
    ];
    expect(order).toEqual([...order].sort((a, b) => (a ?? 0) - (b ?? 0)));
  });

  it("never deletes the anonymous user, which an old guest can't reauthenticate for", async () => {
    // In production `deleteUser()` rejects with auth/requires-recent-login
    // once the anonymous sign-in is more than a few minutes old, which is the
    // normal case. It must not be part of the switch at all: after the records
    // are gone, that failure would leave the person with nothing and no way
    // to reach their Google account.
    mocks.deleteUser.mockRejectedValueOnce({ code: "auth/requires-recent-login" });

    await expect(switchToExistingAccount(credential)).resolves.toBeUndefined();

    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.deleteUserRecords).toHaveBeenCalledWith("guest-1");
    expect(mocks.signInWithCredential).toHaveBeenCalledWith(mocks.auth, credential);
    expect(mocks.reloadApp).toHaveBeenCalledTimes(1);
  });

  it("skips the deletion when the guest is already gone (a retried switch)", async () => {
    mocks.auth.currentUser = null;

    await switchToExistingAccount(credential);

    expect(mocks.deleteUserRecords).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.signInWithCredential).toHaveBeenCalledWith(mocks.auth, credential);
    expect(mocks.reloadApp).toHaveBeenCalledTimes(1);
  });

  it("signs in even when the guest's cache won't clear", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.clearFirestoreAccountCache.mockRejectedValueOnce(new Error("blocked"));

    await expect(switchToExistingAccount(credential)).resolves.toBeUndefined();
    expect(mocks.signInWithCredential).toHaveBeenCalledTimes(1);
    expect(mocks.reloadApp).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("stops before switching accounts when a record delete fails", async () => {
    const cause = new Error("offline");
    mocks.deleteUserRecords.mockRejectedValueOnce(cause);

    await expect(switchToExistingAccount(credential)).rejects.toMatchObject({
      code: GUEST_DELETE_PARTIAL,
      cause,
    });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.signInWithCredential).not.toHaveBeenCalled();
    expect(mocks.reloadApp).not.toHaveBeenCalled();
  });

  it("explains a sign-in failure that happened after the guest's records were deleted", async () => {
    const cause = { code: "auth/network-request-failed" };
    mocks.signInWithCredential.mockRejectedValueOnce(cause);

    await expect(switchToExistingAccount(credential)).rejects.toMatchObject({
      code: GUEST_SIGN_IN_AFTER_DELETE,
      cause,
    });
    expect(mocks.deleteUserRecords).toHaveBeenCalledTimes(1);
    expect(mocks.signInWithCredential).toHaveBeenCalledTimes(1);
    expect(mocks.reloadApp).not.toHaveBeenCalled();
  });

  it("passes a sign-in failure straight through when no guest was deleted", async () => {
    mocks.auth.currentUser = null;
    mocks.signInWithCredential.mockRejectedValueOnce({ code: "auth/invalid-credential" });

    await expect(switchToExistingAccount(credential)).rejects.toEqual({
      code: "auth/invalid-credential",
    });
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

  it("says the guest's data is gone when the switch's sign-in fails", () => {
    const problem = describeSignInError({ code: GUEST_SIGN_IN_AFTER_DELETE });
    expect(problem.kind).toBe("after-delete");
    if (problem.kind !== "quiet") expect(problem.message).toMatch(/records are gone/i);
  });

  it("warns that some data may already be deleted when the deletion fails part-way", () => {
    const problem = describeSignInError({ code: GUEST_DELETE_PARTIAL });
    expect(problem.kind).toBe("delete-partial");
    if (problem.kind !== "quiet") {
      expect(problem.message).toMatch(/may already be deleted/i);
      expect(problem.message).toMatch(/try again/i);
    }
  });

  it("falls back to a retry message for anything else", () => {
    const problem = describeSignInError(new Error("boom"));
    expect(problem.kind).toBe("unknown");
    if (problem.kind !== "quiet") expect(problem.message).toMatch(/try again/i);
    expect(describeSignInError(null).kind).toBe("unknown");
  });
});
