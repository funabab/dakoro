import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectTimeZone, ensureUserRecord } from "./user-record";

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
  };
});

vi.mock("firebase/firestore", () => ({
  doc: firestore.doc,
  runTransaction: firestore.runTransaction,
  serverTimestamp: firestore.serverTimestamp,
}));
vi.mock("~/lib/firebase", () => ({ getFirebase: () => ({ db: firestore.db }) }));

beforeEach(() => {
  vi.clearAllMocks();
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
