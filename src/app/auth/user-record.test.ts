import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buddyProfileSchema,
  detectTimeZone,
  ensureUserRecord,
  readUserRecord,
} from "./user-record";

const firestore = vi.hoisted(() => {
  const userRef = { path: "users/u1" };
  return {
    userRef,
    db: { name: "test-db" },
    doc: vi.fn(() => userRef),
    runTransaction: vi.fn(),
    serverTimestamp: vi.fn(() => ({ __serverTimestamp: true })),
    get: vi.fn(),
    set: vi.fn(),
    getDoc: vi.fn(),
    getDocFromCache: vi.fn(),
  };
});

vi.mock("firebase/firestore", () => ({
  doc: firestore.doc,
  getDoc: firestore.getDoc,
  getDocFromCache: firestore.getDocFromCache,
  runTransaction: firestore.runTransaction,
  serverTimestamp: firestore.serverTimestamp,
}));
vi.mock("~/lib/firebase", () => ({ getFirestoreDb: () => Promise.resolve(firestore.db) }));

beforeEach(() => {
  vi.clearAllMocks();
  firestore.getDoc.mockReset();
  firestore.getDocFromCache.mockReset();
  firestore.runTransaction.mockImplementation(
    async (_db: unknown, update: (tx: unknown) => Promise<void>) =>
      update({ get: firestore.get, set: firestore.set }),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("detectTimeZone", () => {
  it("returns the IANA zone from Intl", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Africa/Lagos",
    } as Intl.ResolvedDateTimeFormatOptions);
    expect(detectTimeZone()).toBe("Africa/Lagos");
  });

  it("falls back to UTC when Intl has no zone or throws", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "",
    } as Intl.ResolvedDateTimeFormatOptions);
    expect(detectTimeZone()).toBe("UTC");

    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(() => {
      throw new Error("Intl unavailable");
    });
    expect(detectTimeZone()).toBe("UTC");
  });
});

describe("buddyProfileSchema", () => {
  const avatar = { style: "bottts", seed: "dot" };

  it("agrees with the rules on trimmed, non-empty, capped text", () => {
    const parse = (userName: string) => buddyProfileSchema.safeParse({ userName, avatar });

    expect(parse("Ada").success).toBe(true);
    expect(parse("  Ada  ").success).toBe(true);
    expect(parse("   ").success).toBe(false);
    expect(parse("").success).toBe(false);
    expect(parse("a".repeat(40)).success).toBe(true);
    expect(parse("a".repeat(41)).success).toBe(false);
    expect(
      buddyProfileSchema.safeParse({
        userName: "Ada",
        avatar: { style: "s".repeat(64), seed: "d".repeat(64) },
      }).success,
    ).toBe(true);
    expect(
      buddyProfileSchema.safeParse({
        userName: "Ada",
        avatar: { style: "s".repeat(65), seed: "dot" },
      }).success,
    ).toBe(false);
  });
});

describe("readUserRecord", () => {
  const record = {
    timeZone: "Africa/Lagos",
    createdAt: { seconds: 1 },
    buddy: { userName: "Ada", avatar: { style: "bottts", seed: "dot" } },
  };

  it("returns the account record with its Buddy fields", async () => {
    firestore.getDoc.mockResolvedValue({ exists: () => true, data: () => record });

    await expect(readUserRecord("u1")).resolves.toEqual(record);
    expect(firestore.doc).toHaveBeenCalledWith(firestore.db, "users", "u1");
  });

  it("returns null when the record does not exist", async () => {
    firestore.getDoc.mockResolvedValue({ exists: () => false });

    await expect(readUserRecord("u1")).resolves.toBeNull();
  });

  it("keeps the record when Buddy fields are unusable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    firestore.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        timeZone: "Africa/Lagos",
        createdAt: { seconds: 1 },
        buddy: { userName: "   ", avatar: { style: "bottts", seed: "dot" } },
      }),
    });

    // A bad Buddy profile means Buddy setup again, not an unreadable account.
    await expect(readUserRecord("u1")).resolves.toEqual({
      timeZone: "Africa/Lagos",
      createdAt: { seconds: 1 },
    });
    expect(warn).toHaveBeenCalled();
  });

  it("returns null when the record itself is unreadable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    firestore.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ timeZone: "", createdAt: { seconds: 1 } }),
    });

    await expect(readUserRecord("u1")).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it("falls back to the persistent cache when the network read fails", async () => {
    const offline = new Error("offline");
    firestore.getDoc.mockRejectedValue(offline);
    firestore.getDocFromCache.mockResolvedValue({
      exists: () => true,
      data: () => record,
    });

    // A returning account still reaches the dashboard offline (PRD 9.18).
    await expect(readUserRecord("u1")).resolves.toEqual(record);
  });

  it("keeps the error when neither the network nor the cache has the record", async () => {
    const offline = new Error("offline");
    firestore.getDoc.mockRejectedValue(offline);
    firestore.getDocFromCache.mockRejectedValue(new Error("no cached document"));

    // A first-time user has no cached copy: the gate still offers a retry.
    await expect(readUserRecord("u1")).rejects.toBe(offline);
  });
});

describe("ensureUserRecord", () => {
  it("creates the record with the time zone and a server timestamp", async () => {
    firestore.get.mockResolvedValue({ exists: () => false });

    await ensureUserRecord("u1", "Africa/Lagos");

    expect(firestore.doc).toHaveBeenCalledWith(firestore.db, "users", "u1");
    expect(firestore.get).toHaveBeenCalledWith(firestore.userRef);
    expect(firestore.serverTimestamp).toHaveBeenCalledTimes(1);
    expect(firestore.set).toHaveBeenCalledWith(firestore.userRef, {
      timeZone: "Africa/Lagos",
      createdAt: { __serverTimestamp: true },
    });
  });

  it("never overwrites a record that already exists", async () => {
    firestore.get.mockResolvedValue({ exists: () => true });

    await ensureUserRecord("u1", "Africa/Lagos");

    expect(firestore.set).not.toHaveBeenCalled();
  });

  it("uses the detected time zone by default", async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Europe/Berlin",
    } as Intl.ResolvedDateTimeFormatOptions);
    firestore.get.mockResolvedValue({ exists: () => false });

    await ensureUserRecord("u1");

    expect(firestore.set).toHaveBeenCalledWith(
      firestore.userRef,
      expect.objectContaining({ timeZone: "Europe/Berlin" }),
    );
  });
});
