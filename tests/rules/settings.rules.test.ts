import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, SETTINGS_KEYS } from "~/features/settings/settings";

/**
 * The account's settings and the recorded time zone (PRD 9.15, TECH-STACK
 * 8.1): the settings map is closed to the app's keys and values, and the
 * zone changes at most once per interval, stamped by the server, with the
 * old zone kept in the history.
 */
let testEnv: RulesTestEnvironment;

const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080"
).split(":");
const rules = readFileSync("firestore.rules", "utf8");

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: process.env.GCLOUD_PROJECT || "demo-dakoro",
    firestore: { rules, host: emulatorHost, port: Number(emulatorPort) },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

function alice() {
  return testEnv.authenticatedContext("alice").firestore();
}

/** Writes the record as it would stand, past the rules. */
async function seed(data: Record<string, unknown>) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users/alice"), {
      timeZone: "Africa/Lagos",
      createdAt: Timestamp.fromMillis(Date.now() - 400 * DAY_MS),
      ...data,
    });
  });
}

/** The change the app writes: the new zone, the server's time and the history. */
function zoneChange(to: string, history: unknown[], from = "Africa/Lagos", until?: number) {
  return {
    timeZone: to,
    timeZoneChangedAt: serverTimestamp(),
    zoneHistory: [...history, { zone: from, until: until ?? Date.now() + 12 * HOUR_MS }],
  };
}

describe("the account's settings", () => {
  it("names every key the app's schema has", () => {
    const block = rules.slice(rules.indexOf("function isValidSettings"));
    const list = block.slice(block.indexOf("hasOnly(["), block.indexOf("])"));
    const keys = [...list.matchAll(/'([A-Za-z]+)'/g)].map((match) => match[1]);
    expect(keys.sort()).toEqual([...SETTINGS_KEYS].sort());
  });

  it("accepts the app's defaults and a partial map", async () => {
    await seed({});
    const record = doc(alice(), "users/alice");
    await assertSucceeds(updateDoc(record, { settings: DEFAULT_SETTINGS }));
    await assertSucceeds(updateDoc(record, { settings: { theme: "dark" } }));
  });

  it("refuses a key or a value the app doesn't have", async () => {
    await seed({});
    const record = doc(alice(), "users/alice");
    const bad: Record<string, unknown>[] = [
      { ...DEFAULT_SETTINGS, plan: "the plan is never stored" },
      { ...DEFAULT_SETTINGS, theme: "sepia" },
      { ...DEFAULT_SETTINGS, reduceMotion: "never" },
      { ...DEFAULT_SETTINGS, voice: "" },
      { ...DEFAULT_SETTINGS, voice: "v".repeat(65) },
      { ...DEFAULT_SETTINGS, speaksAloud: "yes" },
      { ...DEFAULT_SETTINGS, voiceSpeed: "fastest" },
      { ...DEFAULT_SETTINGS, voiceInput: "maybe" },
      { ...DEFAULT_SETTINGS, defaultMode: "strict" },
      { ...DEFAULT_SETTINGS, defaultMinutes: 4 },
      { ...DEFAULT_SETTINGS, defaultMinutes: 1441 },
      { ...DEFAULT_SETTINGS, defaultMinutes: 25.5 },
      { ...DEFAULT_SETTINGS, extensionMinutes: 0 },
      { ...DEFAULT_SETTINGS, extensionMinutes: 61 },
      { ...DEFAULT_SETTINGS, musicVolume: 101 },
      { ...DEFAULT_SETTINGS, musicVolume: -1 },
      { ...DEFAULT_SETTINGS, musicTrack: "plucks" },
      { ...DEFAULT_SETTINGS, modelLoading: "lazy" },
      { ...DEFAULT_SETTINGS, modelUnloading: "always" },
      { ...DEFAULT_SETTINGS, unloadAfterMinutes: 0 },
      { ...DEFAULT_SETTINGS, unloadAfterMinutes: 1441 },
    ];
    for (const settings of bad) {
      await assertFails(updateDoc(record, { settings }));
    }
    await assertFails(updateDoc(record, { settings: "dark" }));
  });

  it("keeps settings private to their owner", async () => {
    await seed({ settings: DEFAULT_SETTINGS });
    const bob = testEnv.authenticatedContext("bob").firestore();
    await assertFails(updateDoc(doc(bob, "users/alice"), { settings: { theme: "dark" } }));
  });

  it("cannot be saved once the account is being deleted", async () => {
    await seed({ deletingAt: Timestamp.fromMillis(Date.now() - 1000) });
    await assertFails(updateDoc(doc(alice(), "users/alice"), { settings: DEFAULT_SETTINGS }));
  });
});

describe("changing the recorded time zone", () => {
  it("allows an account's first change, with the old zone kept in the history", async () => {
    await seed({});
    await assertSucceeds(updateDoc(doc(alice(), "users/alice"), zoneChange("Europe/Berlin", [])));
  });

  it("refuses a second change inside the interval and allows one after it", async () => {
    const history = [{ zone: "Africa/Lagos", until: Date.now() - 28 * DAY_MS }];
    await seed({
      timeZone: "Europe/Berlin",
      timeZoneChangedAt: Timestamp.fromMillis(Date.now() - 29 * DAY_MS),
      zoneHistory: history,
    });
    const record = doc(alice(), "users/alice");
    await assertFails(updateDoc(record, zoneChange("Asia/Tokyo", history, "Europe/Berlin")));

    await seed({
      timeZone: "Europe/Berlin",
      timeZoneChangedAt: Timestamp.fromMillis(Date.now() - 31 * DAY_MS),
      zoneHistory: history,
    });
    await assertSucceeds(updateDoc(record, zoneChange("Asia/Tokyo", history, "Europe/Berlin")));
  });

  it("needs the server's time, a real zone and exactly one new history entry", async () => {
    await seed({});
    const record = doc(alice(), "users/alice");
    const until = Date.now() + 12 * HOUR_MS;
    // The zone alone, with no stamp or history.
    await assertFails(updateDoc(record, { timeZone: "Europe/Berlin" }));
    // A time the client chose.
    await assertFails(
      updateDoc(record, {
        timeZone: "Europe/Berlin",
        timeZoneChangedAt: Timestamp.fromMillis(Date.now() - 40 * DAY_MS),
        zoneHistory: [{ zone: "Africa/Lagos", until }],
      }),
    );
    // Not a zone name.
    await assertFails(updateDoc(record, zoneChange("not a zone!", [])));
    await assertFails(updateDoc(record, zoneChange("", [])));
    // The history must record the zone that was replaced.
    await assertFails(updateDoc(record, zoneChange("Europe/Berlin", [], "Asia/Tokyo")));
    // No entry, two entries, or an entry with extra fields.
    await assertFails(
      updateDoc(record, {
        timeZone: "Europe/Berlin",
        timeZoneChangedAt: serverTimestamp(),
        zoneHistory: [],
      }),
    );
    await assertFails(
      updateDoc(record, {
        timeZone: "Europe/Berlin",
        timeZoneChangedAt: serverTimestamp(),
        zoneHistory: [
          { zone: "Africa/Lagos", until },
          { zone: "Africa/Lagos", until },
        ],
      }),
    );
    await assertFails(
      updateDoc(record, {
        timeZone: "Europe/Berlin",
        timeZoneChangedAt: serverTimestamp(),
        zoneHistory: [{ zone: "Africa/Lagos", until, note: "x" }],
      }),
    );
  });

  it("applies from the next day: the old zone ends after now and within a day", async () => {
    await seed({});
    const record = doc(alice(), "users/alice");
    // Already over: today would be recounted in the new zone.
    await assertFails(
      updateDoc(record, zoneChange("Europe/Berlin", [], "Africa/Lagos", Date.now() - HOUR_MS)),
    );
    // Days away: the change would be put off.
    await assertFails(
      updateDoc(record, zoneChange("Europe/Berlin", [], "Africa/Lagos", Date.now() + 3 * DAY_MS)),
    );
    await assertSucceeds(
      updateDoc(record, zoneChange("Europe/Berlin", [], "Africa/Lagos", Date.now() + 25 * HOUR_MS)),
    );
  });

  it("never rewrites the history or the time of the last change", async () => {
    const history = [{ zone: "Africa/Lagos", until: Date.now() - 28 * DAY_MS }];
    await seed({
      timeZone: "Europe/Berlin",
      timeZoneChangedAt: Timestamp.fromMillis(Date.now() - 29 * DAY_MS),
      zoneHistory: history,
    });
    const record = doc(alice(), "users/alice");
    await assertFails(updateDoc(record, { zoneHistory: [] }));
    await assertFails(
      updateDoc(record, { timeZoneChangedAt: Timestamp.fromMillis(Date.now() - 90 * DAY_MS) }),
    );
    await assertFails(updateDoc(record, { timeZoneChangedAt: serverTimestamp() }));
    // An ordinary save leaves all three alone and passes.
    await assertSucceeds(updateDoc(record, { settings: DEFAULT_SETTINGS }));
  });
});
