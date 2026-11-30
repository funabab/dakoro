import { describe, expect, it, vi } from "vitest";
import {
  type DeleteAccountDeps,
  DeleteAccountError,
  type DeleteAccountUser,
  deleteAccount,
  describeDeleteError,
} from "./delete-account";

// The real module reaches for Firebase; these tests drive the order only.
vi.mock("~/lib/firebase", () => ({ getFirebase: vi.fn(), clearFirestoreAccountCache: vi.fn() }));
vi.mock("./delete-user-data", () => ({ deleteUserRecords: vi.fn() }));

const NOW = Date.parse("2026-11-30T12:00:00Z");
const MINUTE = 60_000;

const recentLogin = Object.assign(new Error("recent"), { code: "auth/requires-recent-login" });

function setup(user: DeleteAccountUser | null, overrides: Partial<DeleteAccountDeps> = {}) {
  const calls: string[] = [];
  const deps: DeleteAccountDeps = {
    currentUser: () => user,
    reauthenticate: vi.fn(async () => {
      calls.push("confirm");
    }),
    deleteRecords: vi.fn(async () => {
      calls.push("records");
    }),
    deleteAuthUser: vi.fn(async () => {
      calls.push("account");
    }),
    signOut: vi.fn(async () => {
      calls.push("sign-out");
    }),
    clearCache: vi.fn(async () => {
      calls.push("cache");
    }),
    now: () => NOW,
    ...overrides,
  };
  return { deps, calls };
}

const google = (minutesAgo: number): DeleteAccountUser => ({
  uid: "u1",
  isAnonymous: false,
  lastSignInAt: NOW - minutesAgo * MINUTE,
});
const guest = (minutesAgo: number): DeleteAccountUser => ({
  uid: "g1",
  isAnonymous: true,
  lastSignInAt: NOW - minutesAgo * MINUTE,
});

describe("deleting the account and its data (PRD 9.15)", () => {
  it("deletes every record, then the Auth user, then the cached copy", async () => {
    const { deps, calls } = setup(google(1));
    await deleteAccount(deps);
    expect(calls).toEqual(["records", "account", "cache"]);
    expect(deps.deleteRecords).toHaveBeenCalledWith("u1");
  });

  it("asks Google to confirm first when the sign-in is old, before anything is deleted", async () => {
    const { deps, calls } = setup(google(90));
    await deleteAccount(deps);
    expect(calls).toEqual(["confirm", "records", "account", "cache"]);
  });

  it("deletes nothing when the confirmation is cancelled", async () => {
    const closed = Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" });
    const { deps, calls } = setup(google(90), {
      reauthenticate: vi.fn(async () => {
        throw closed;
      }),
    });
    const failure = await deleteAccount(deps).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(DeleteAccountError);
    expect((failure as DeleteAccountError).stage).toBe("confirm");
    expect(calls).toEqual([]);
    expect(describeDeleteError(failure, false)).toContain("nothing was deleted");
  });

  it("confirms again and retries when Firebase still wants a recent sign-in", async () => {
    const deleteAuthUser = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(recentLogin)
      .mockResolvedValue(undefined);
    const { deps, calls } = setup(google(1), { deleteAuthUser });
    await deleteAccount(deps);
    expect(calls).toEqual(["records", "confirm", "cache"]);
    expect(deleteAuthUser).toHaveBeenCalledTimes(2);
  });

  it("signs a guest out when its Auth user can't be deleted: it has no records left", async () => {
    const { deps, calls } = setup(guest(600), {
      deleteAuthUser: vi.fn(async () => {
        throw recentLogin;
      }),
    });
    await deleteAccount(deps);
    // A guest can never re-authenticate, so it is never asked to.
    expect(deps.reauthenticate).not.toHaveBeenCalled();
    expect(calls).toEqual(["records", "sign-out", "cache"]);
  });

  it("never asks a guest to confirm, however old the sign-in", async () => {
    const { deps, calls } = setup(guest(60 * 24 * 30));
    await deleteAccount(deps);
    expect(calls).toEqual(["records", "account", "cache"]);
  });

  it("says plainly that some data is gone when the records stop part-way", async () => {
    const { deps, calls } = setup(google(1), {
      deleteRecords: vi.fn(async () => {
        throw Object.assign(new Error("unavailable"), { code: "unavailable" });
      }),
    });
    const failure = await deleteAccount(deps).catch((error: unknown) => error);
    expect((failure as DeleteAccountError).stage).toBe("records");
    // The Auth user stays, so the retry can still delete the rest.
    expect(calls).toEqual([]);
    expect(deps.deleteAuthUser).not.toHaveBeenCalled();
    const words = describeDeleteError(failure, false);
    expect(words).toContain("Some of your data is already deleted");
    expect(words).toContain("Try again to delete the rest");
  });

  it("says the data is gone when only the account's removal failed", async () => {
    const { deps } = setup(google(1), {
      deleteAuthUser: vi.fn(async () => {
        throw new Error("network");
      }),
    });
    const failure = await deleteAccount(deps).catch((error: unknown) => error);
    expect((failure as DeleteAccountError).stage).toBe("account");
    expect(describeDeleteError(failure, false)).toContain("Your data is deleted");
    expect(describeDeleteError(failure, true)).toContain("Your data is deleted");
  });

  it("is safe to run again after a failure", async () => {
    const deleteRecords = vi
      .fn<(uid: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const { deps } = setup(google(1), { deleteRecords });
    await expect(deleteAccount(deps)).rejects.toBeInstanceOf(DeleteAccountError);
    await expect(deleteAccount(deps)).resolves.toBeUndefined();
    expect(deps.deleteAuthUser).toHaveBeenCalledTimes(1);
  });

  it("finishes even when the cache won't clear", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { deps } = setup(google(1), {
      clearCache: vi.fn(async () => {
        throw new Error("idb");
      }),
    });
    await expect(deleteAccount(deps)).resolves.toBeUndefined();
  });

  it("does nothing when nobody is signed in", async () => {
    const { deps, calls } = setup(null);
    await deleteAccount(deps);
    expect(calls).toEqual([]);
  });

  it("explains a blocked popup", () => {
    const blocked = new DeleteAccountError(
      "confirm",
      Object.assign(new Error("blocked"), { code: "auth/popup-blocked" }),
    );
    expect(describeDeleteError(blocked, false)).toContain("Allow pop-ups");
  });
});
