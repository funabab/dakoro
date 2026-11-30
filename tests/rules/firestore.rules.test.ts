import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let testEnv: RulesTestEnvironment;

const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080"
).split(":");

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: process.env.GCLOUD_PROJECT || "demo-dakoro",
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: emulatorHost,
      port: Number(emulatorPort),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe("firestore.rules", () => {
  it("lets a user read and write their own records", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice/settings/main"), { theme: "dark" }));
    await assertSucceeds(getDoc(doc(db, "users/alice/settings/main")));
  });

  it("blocks reading or writing another user's records", async () => {
    const db = testEnv.authenticatedContext("bob").firestore();
    await assertFails(getDoc(doc(db, "users/alice/settings/main")));
    await assertFails(setDoc(doc(db, "users/alice/settings/main"), { theme: "light" }));
  });

  it("blocks signed-out access", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "users/alice/settings/main")));
  });

  it("denies anything outside users/{userId}", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(setDoc(doc(db, "public/anything"), { value: 1 }));
  });
});

describe("the user record at users/{userId}", () => {
  it("accepts the first-sign-in record with server time and a time zone", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(
      setDoc(doc(db, "users/alice"), { timeZone: "Africa/Lagos", createdAt: serverTimestamp() }),
    );
    await assertSucceeds(getDoc(doc(db, "users/alice")));
  });

  it("rejects a client clock for createdAt", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      setDoc(doc(db, "users/alice"), {
        timeZone: "Africa/Lagos",
        createdAt: new Date("2026-01-01"),
      }),
    );
  });

  it("rejects a missing, empty or badly typed time zone", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(setDoc(doc(db, "users/alice"), { createdAt: serverTimestamp() }));
    await assertFails(
      setDoc(doc(db, "users/alice"), { timeZone: "", createdAt: serverTimestamp() }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice"), { timeZone: 42, createdAt: serverTimestamp() }),
    );
  });

  it("rejects extra fields at creation time", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      setDoc(doc(db, "users/alice"), {
        timeZone: "Africa/Lagos",
        createdAt: serverTimestamp(),
        displayName: "Alice",
      }),
    );
  });

  it("keeps the record owner-only", async () => {
    const alice = testEnv.authenticatedContext("alice").firestore();
    await setDoc(doc(alice, "users/alice"), {
      timeZone: "Africa/Lagos",
      createdAt: serverTimestamp(),
    });

    const bob = testEnv.authenticatedContext("bob").firestore();
    await assertFails(getDoc(doc(bob, "users/alice")));
    await assertFails(
      setDoc(doc(bob, "users/alice"), {
        timeZone: "Europe/Berlin",
        createdAt: serverTimestamp(),
      }),
    );

    const signedOut = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(signedOut, "users/alice"), {
        timeZone: "Africa/Lagos",
        createdAt: serverTimestamp(),
      }),
    );
  });

  it("lets the owner update the record but never its creation time", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const record = doc(db, "users/alice");
    await setDoc(record, { timeZone: "Africa/Lagos", createdAt: serverTimestamp() });

    await assertSucceeds(
      updateDoc(record, { buddy: { userName: "Ada", avatar: { kind: "eri" } } }),
    );
    await assertFails(updateDoc(record, { createdAt: new Date("2026-01-01") }));
    // The zone only changes through the time zone change (settings.rules.test.ts).
    await assertFails(updateDoc(record, { timeZone: "Europe/Berlin" }));
  });

  it("lets the owner store the name Buddy calls the user and Buddy's look", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const record = doc(db, "users/alice");
    await setDoc(record, { timeZone: "Africa/Lagos", createdAt: serverTimestamp() });

    await assertSucceeds(
      updateDoc(record, {
        buddy: { userName: "Ada", avatar: { kind: "dicebear", style: "bottts", seed: "dot" } },
      }),
    );
    await assertSucceeds(getDoc(record));

    // Eri is the default look: a map with only its kind.
    await assertSucceeds(
      updateDoc(record, { buddy: { userName: "Ada", avatar: { kind: "eri" } } }),
    );
  });

  it("rejects a Buddy profile that doesn't match the schema", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const record = doc(db, "users/alice");
    await setDoc(record, { timeZone: "Africa/Lagos", createdAt: serverTimestamp() });

    const dicebear = { kind: "dicebear", style: "bottts", seed: "dot" };
    const invalid = [
      { avatar: dicebear },
      { userName: "", avatar: dicebear },
      { userName: "   ", avatar: dicebear },
      { userName: 42, avatar: dicebear },
      { userName: "Ada" },
      { userName: "Ada", avatar: { kind: "dicebear", seed: "dot" } },
      { userName: "Ada", avatar: { kind: "dicebear", style: "", seed: "dot" } },
      { userName: "Ada", avatar: { kind: "dicebear", style: "   ", seed: "dot" } },
      { userName: "Ada", avatar: { kind: "dicebear", style: "bottts", seed: "   " } },
      { userName: "Ada", avatar: { kind: "dicebear", style: "bottts", seed: 7 } },
      { userName: "Ada", avatar: { ...dicebear, extra: true } },
      { userName: "Ada", avatar: "bottts" },
      // Eri is closed too: no DiceBear fields, no extras, no other kind.
      { userName: "Ada", avatar: { kind: "eri", style: "bottts", seed: "dot" } },
      { userName: "Ada", avatar: { kind: "eri", extra: true } },
      { userName: "Ada", avatar: { kind: "dicebear" } },
      { userName: "Ada", avatar: { kind: "bottts", style: "bottts", seed: "dot" } },
      { userName: "Ada", avatar: { style: "bottts", seed: "dot" } },
      { userName: "Ada", avatar: { kind: 7 } },
      { userName: "Ada", avatar: dicebear, extra: true },
      "Buddy",
    ];
    for (const buddy of invalid) {
      await assertFails(updateDoc(record, { buddy }));
    }
  });

  it("caps the name and the avatar text at the schema's limits", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const record = doc(db, "users/alice");
    await setDoc(record, { timeZone: "Africa/Lagos", createdAt: serverTimestamp() });

    const avatar = (style: string, seed: string) => ({ kind: "dicebear", style, seed });
    await assertSucceeds(
      updateDoc(record, {
        buddy: { userName: "a".repeat(40), avatar: avatar("s".repeat(64), "d".repeat(64)) },
      }),
    );
    await assertFails(
      updateDoc(record, { buddy: { userName: "a".repeat(41), avatar: avatar("bottts", "dot") } }),
    );
    await assertFails(
      updateDoc(record, { buddy: { userName: "Ada", avatar: avatar("s".repeat(65), "dot") } }),
    );
    await assertFails(
      updateDoc(record, { buddy: { userName: "Ada", avatar: avatar("bottts", "d".repeat(65)) } }),
    );

    // The app trims before writing; surrounding spaces are the same value.
    await assertSucceeds(
      updateDoc(record, { buddy: { userName: "  Ada  ", avatar: avatar("bottts", "dot") } }),
    );
  });

  it("counts the same unit as the app's Zod schema, including emoji", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const record = doc(db, "users/alice");
    await setDoc(record, { timeZone: "Africa/Lagos", createdAt: serverTimestamp() });

    const avatar = (style: string, seed: string) => ({ kind: "dicebear", style, seed });
    // Firestore's string size() counts UTF-16 code units, which is exactly
    // what Zod's .max() counts. Each emoji is 2 units, so 20 fit the 40 cap
    // and 21 don't; the app's schema test pins the same boundary.
    await assertSucceeds(
      updateDoc(record, {
        buddy: {
          userName: "😀".repeat(20),
          avatar: avatar("😀".repeat(32), "😀".repeat(32)),
        },
      }),
    );
    await assertFails(
      updateDoc(record, { buddy: { userName: "😀".repeat(21), avatar: avatar("bottts", "dot") } }),
    );
    await assertFails(
      updateDoc(record, {
        buddy: { userName: "Ada", avatar: avatar("😀".repeat(33), "dot") },
      }),
    );
  });

  it("rejects extra fields written with the Buddy profile", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const record = doc(db, "users/alice");
    await setDoc(record, { timeZone: "Africa/Lagos", createdAt: serverTimestamp() });

    await assertFails(
      updateDoc(record, {
        buddy: { userName: "Ada", avatar: { kind: "dicebear", style: "bottts", seed: "dot" } },
        theme: "dark",
      }),
    );
  });
});
