import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../settings/settings";
import {
  buddyProfileSchema,
  changeTimeZone,
  detectTimeZone,
  ensureUserRecord,
  oldZoneEnd,
  readUserRecord,
  saveBuddyProfile,
  TimeZoneChangeNearMidnightError,
} from "./user-record";

const avatar = { kind: "dicebear", style: "bottts", seed: "dot" } as const;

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
    updateDoc: vi.fn(),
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
  updateDoc: firestore.updateDoc,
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
        avatar: { kind: "dicebear", style: "s".repeat(64), seed: "d".repeat(64) },
      }).success,
    ).toBe(true);
    expect(
      buddyProfileSchema.safeParse({
        userName: "Ada",
        avatar: { kind: "dicebear", style: "s".repeat(65), seed: "dot" },
      }).success,
    ).toBe(false);
  });

  it("counts the same unit as the rules, so emoji hit the cap together", () => {
    // Built from a code point: src must not contain raw emoji (Emoji.test).
    // Firestore's size() counts UTF-16 code units (JS string length), while
    // Zod 4's .max() counts code points, so the schema measures value.length:
    // 20 emoji are 40 units and fit; 21 are 42 and don't.
    const emoji = String.fromCodePoint(0x1f600);
    const parse = (userName: string) => buddyProfileSchema.safeParse({ userName, avatar });

    expect(parse(emoji.repeat(20)).success).toBe(true);
    expect(parse(emoji.repeat(21)).success).toBe(false);
    expect(
      buddyProfileSchema.safeParse({
        userName: "Ada",
        avatar: { kind: "dicebear", style: emoji.repeat(32), seed: emoji.repeat(32) },
      }).success,
    ).toBe(true);
    expect(
      buddyProfileSchema.safeParse({
        userName: "Ada",
        avatar: { kind: "dicebear", style: emoji.repeat(33), seed: "dot" },
      }).success,
    ).toBe(false);
  });

  it("accepts Eri or a DiceBear character, and nothing in between", () => {
    const parse = (candidate: unknown) =>
      buddyProfileSchema.safeParse({ userName: "Ada", avatar: candidate });

    expect(parse({ kind: "eri" }).success).toBe(true);
    expect(parse(avatar).success).toBe(true);
    expect(parse({ kind: "dicebear", style: "bottts" }).success).toBe(false);
    expect(parse({ kind: "dicebear", seed: "dot" }).success).toBe(false);
    expect(parse({ kind: "eri", style: "bottts", seed: "dot" }).success).toBe(false);
    expect(parse({ kind: "eri", extra: true }).success).toBe(false);
    expect(parse({ kind: "other" }).success).toBe(false);
    expect(parse({ style: "bottts", seed: "dot" }).success).toBe(false);
    expect(parse({ kind: "dicebear", style: "bottts", seed: "dot", extra: true }).success).toBe(
      false,
    );
  });
});

describe("readUserRecord", () => {
  const record = {
    timeZone: "Africa/Lagos",
    createdAt: { seconds: 1 },
    buddy: { userName: "Ada", avatar },
  };
  /** What the reader adds: the settings' defaults and no zone change yet. */
  const account = { settings: DEFAULT_SETTINGS, zoneHistory: [], timeZoneChangedAt: null };
  const read = { ...record, ...account };

  it("returns the account record with its Buddy fields", async () => {
    firestore.getDoc.mockResolvedValue({ exists: () => true, data: () => record });

    await expect(readUserRecord("u1")).resolves.toEqual(read);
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
        buddy: { userName: "   ", avatar },
      }),
    });

    // A bad Buddy profile means Buddy setup again, not an unreadable account.
    await expect(readUserRecord("u1")).resolves.toEqual({
      timeZone: "Africa/Lagos",
      createdAt: { seconds: 1 },
      ...account,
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
    const offline = Object.assign(new Error("offline"), { code: "unavailable" });
    firestore.getDoc.mockRejectedValue(offline);
    firestore.getDocFromCache.mockResolvedValue({
      exists: () => true,
      data: () => record,
    });

    // A returning account still reaches the dashboard offline (PRD 9.18).
    await expect(readUserRecord("u1")).resolves.toEqual(read);
  });

  it("falls back on a timeout as well", async () => {
    const timeout = Object.assign(new Error("timed out"), { code: "deadline-exceeded" });
    firestore.getDoc.mockRejectedValue(timeout);
    firestore.getDocFromCache.mockResolvedValue({
      exists: () => true,
      data: () => record,
    });

    await expect(readUserRecord("u1")).resolves.toEqual(read);
  });

  it("keeps a permission error instead of falling back to stale data", async () => {
    const denied = Object.assign(new Error("denied"), { code: "permission-denied" });
    firestore.getDoc.mockRejectedValue(denied);

    await expect(readUserRecord("u1")).rejects.toBe(denied);
    expect(firestore.getDocFromCache).not.toHaveBeenCalled();
  });

  it("keeps the error when neither the network nor the cache has the record", async () => {
    const offline = Object.assign(new Error("offline"), { code: "unavailable" });
    firestore.getDoc.mockRejectedValue(offline);
    firestore.getDocFromCache.mockRejectedValue(new Error("no cached document"));

    // A first-time user has no cached copy: the gate still offers a retry.
    await expect(readUserRecord("u1")).rejects.toBe(offline);
  });
});

describe("saveBuddyProfile", () => {
  it("writes the trimmed profile to the account record", async () => {
    await saveBuddyProfile("u1", {
      userName: "  Ada  ",
      avatar: { kind: "dicebear", style: "bottts-neutral", seed: "friend" },
    });

    expect(firestore.doc).toHaveBeenCalledWith(firestore.db, "users", "u1");
    expect(firestore.updateDoc).toHaveBeenCalledWith(firestore.userRef, {
      buddy: {
        userName: "Ada",
        avatar: { kind: "dicebear", style: "bottts-neutral", seed: "friend" },
      },
    });
  });

  it("never writes a profile the rules would reject", async () => {
    await expect(saveBuddyProfile("u1", { userName: "   ", avatar })).rejects.toThrow();
    expect(firestore.updateDoc).not.toHaveBeenCalled();
  });

  it("passes a failed write through to the screen", async () => {
    const failure = new Error("offline");
    firestore.updateDoc.mockRejectedValueOnce(failure);

    await expect(saveBuddyProfile("u1", { userName: "Ada", avatar })).rejects.toBe(failure);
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

describe("the instant a replaced zone stops applying (PRD 9.15)", () => {
  // Lagos is UTC+1 all year: its midnight is 23:00 UTC.
  const midnight = Date.parse("2026-11-30T23:00:00Z");

  it("is the start of tomorrow in that zone, on a quarter hour of UTC", () => {
    const until = oldZoneEnd(Date.parse("2026-11-30T11:00:00Z"), "Africa/Lagos");
    expect(until).toBe(midnight);
    // The rules check both: every zone's offset is a multiple of 15 minutes.
    for (const zone of ["Asia/Kathmandu", "Pacific/Chatham", "Australia/Eucla", "Asia/Kolkata"]) {
      expect(oldZoneEnd(Date.parse("2026-11-30T11:00:00Z"), zone) % 900_000).toBe(0);
    }
  });

  it("refuses in the last minutes before that midnight, which the rules would refuse", () => {
    expect(() => oldZoneEnd(midnight - 15 * 60_000, "Africa/Lagos")).toThrow(
      TimeZoneChangeNearMidnightError,
    );
    expect(() => oldZoneEnd(midnight - 1000, "Africa/Lagos")).toThrow(
      TimeZoneChangeNearMidnightError,
    );
    // Just outside the gap, and just after midnight, it goes through.
    expect(oldZoneEnd(midnight - 17 * 60_000, "Africa/Lagos")).toBe(midnight);
    expect(oldZoneEnd(midnight + 1000, "Africa/Lagos")).toBe(midnight + 86_400_000);
  });

  it("writes nothing and says why when the change is asked for too close to midnight", async () => {
    const update = vi.fn();
    firestore.runTransaction.mockImplementation(
      async (_db: unknown, run: (tx: unknown) => Promise<unknown>) =>
        run({
          get: async () => ({ exists: () => true, data: () => ({ timeZone: "Africa/Lagos" }) }),
          update,
        }),
    );

    await expect(changeTimeZone("u1", "Asia/Tokyo", midnight - 5 * 60_000)).rejects.toBeInstanceOf(
      TimeZoneChangeNearMidnightError,
    );
    expect(update).not.toHaveBeenCalled();

    await expect(changeTimeZone("u1", "Asia/Tokyo", midnight - 3_600_000)).resolves.toEqual({
      timeZone: "Asia/Tokyo",
      zoneHistory: [{ zone: "Africa/Lagos", until: midnight }],
    });
    expect(update).toHaveBeenCalledTimes(1);
  });
});
