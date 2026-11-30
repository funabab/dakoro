import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteUserRecords,
  USER_RECORD_COLLECTIONS,
  USER_RECORD_SINGLETONS,
} from "./delete-user-data";

const mocks = vi.hoisted(() => {
  const batch = { delete: vi.fn(), commit: vi.fn(async () => undefined) };
  return {
    ensureUserRecord: vi.fn(async () => undefined),
    collection: vi.fn((_db: unknown, ...path: string[]) => ({ path: path.join("/") })),
    doc: vi.fn((_db: unknown, ...path: string[]) => ({ path: path.join("/") })),
    getDocs: vi.fn(),
    limit: vi.fn((value: number) => ({ limit: value })),
    query: vi.fn((ref: unknown) => ref),
    writeBatch: vi.fn(() => batch),
    batch,
    deleteDoc: vi.fn(async () => undefined),
    updateDoc: vi.fn(async () => undefined),
    serverTimestamp: vi.fn(() => "server-time"),
  };
});

vi.mock("firebase/firestore", () => mocks);
vi.mock("~/lib/firebase", () => ({ getFirestoreDb: async () => ({ name: "db" }) }));
vi.mock("./user-record", () => ({ ensureUserRecord: mocks.ensureUserRecord }));

/** One page with a single record, so the loop stops after one batch. */
function pageFor(path: string) {
  const record = { ref: { path: `${path}/r1` } };
  return { empty: false, size: 1, docs: [record] };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.writeBatch.mockImplementation(() => mocks.batch);
  mocks.getDocs.mockImplementation(async (ref: { path: string }) => pageFor(ref.path));
});

describe("deleteUserRecords", () => {
  it("marks the account, deletes every known collection, then the user record", async () => {
    await deleteUserRecords("guest-1");

    expect(mocks.ensureUserRecord).toHaveBeenCalledWith("guest-1");
    expect(mocks.updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "users/guest-1" }),
      {
        deletingAt: "server-time",
      },
    );

    const readPaths = mocks.getDocs.mock.calls.map(([ref]) => (ref as { path: string }).path);
    expect(readPaths).toEqual(USER_RECORD_COLLECTIONS.map((name) => `users/guest-1/${name}`));

    expect(mocks.batch.delete).toHaveBeenCalledTimes(USER_RECORD_COLLECTIONS.length);
    // The two single documents and the user record, the user record last.
    expect(mocks.deleteDoc).toHaveBeenCalledTimes(USER_RECORD_SINGLETONS.length + 1);
    expect(mocks.deleteDoc).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "users/guest-1" }),
    );
    for (const path of USER_RECORD_SINGLETONS) {
      expect(mocks.deleteDoc).toHaveBeenCalledWith(
        expect.objectContaining({ path: `users/guest-1/${path.join("/")}` }),
      );
    }

    const markOrder = mocks.updateDoc.mock.invocationCallOrder[0] ?? 0;
    const lastDelete = mocks.deleteDoc.mock.invocationCallOrder.at(-1) ?? 0;
    for (const order of mocks.getDocs.mock.invocationCallOrder) {
      expect(order).toBeGreaterThan(markOrder);
      expect(order).toBeLessThan(lastDelete);
    }
  });

  it("deletes a full page in one batch and keeps going", async () => {
    let pages = 0;
    mocks.getDocs.mockImplementation(async (ref: { path: string }) => {
      // The first collection has 450 records, the next page is empty; every
      // other collection is empty.
      if (ref.path.endsWith("/sessions")) {
        pages += 1;
        if (pages === 1) {
          return {
            empty: false,
            size: 450,
            docs: Array.from({ length: 450 }, (_, index) => ({
              ref: { path: `${ref.path}/r${index}` },
            })),
          };
        }
      }
      return { empty: true, size: 0, docs: [] };
    });

    await deleteUserRecords("guest-1");

    expect(mocks.batch.commit).toHaveBeenCalledTimes(1);
    expect(mocks.batch.delete).toHaveBeenCalledTimes(450);
  });

  it("stops before deleting the user record when a batch fails", async () => {
    mocks.batch.commit.mockRejectedValueOnce(new Error("offline"));

    await expect(deleteUserRecords("guest-1")).rejects.toThrow(/offline/i);
    expect(mocks.deleteDoc).not.toHaveBeenCalled();
  });
});
