/**
 * Firestore REST values and seeds for the emulator, so a spec can stand in
 * for what a returning account already has. The writes use the owner token:
 * the security rules have their own tests (tests/rules); a spec is proving
 * what the app does with the records, not what the database accepts.
 */

const project = process.env.GCLOUD_PROJECT ?? "demo-dakoro";

function firestoreHost(): string {
  const value = process.env.FIRESTORE_EMULATOR_HOST;
  if (!value) throw new Error("FIRESTORE_EMULATOR_HOST is missing. Run `pnpm test:e2e`.");
  return value;
}

const OWNER = { "Content-Type": "application/json", Authorization: "Bearer owner" };

/** A plain value as Firestore's REST API writes it. `Date` is a timestamp. */
export function value(input: unknown): Record<string, unknown> {
  if (input === null) return { nullValue: null };
  if (typeof input === "string") return { stringValue: input };
  if (typeof input === "boolean") return { booleanValue: input };
  if (typeof input === "number") {
    return Number.isInteger(input) ? { integerValue: String(input) } : { doubleValue: input };
  }
  if (input instanceof Date) return { timestampValue: input.toISOString() };
  if (Array.isArray(input)) return { arrayValue: { values: input.map(value) } };
  if (typeof input === "object") {
    return { mapValue: { fields: fields(input as Record<string, unknown>) } };
  }
  throw new Error(`Unsupported Firestore fixture value: ${String(input)}`);
}

export function fields(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input)
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => [key, value(entry)]),
  );
}

/** A stored value back as a plain one, for assertions. */
export function plain(stored: unknown): unknown {
  if (typeof stored !== "object" || stored === null) return stored;
  const entry = stored as Record<string, unknown>;
  if ("nullValue" in entry) return null;
  if ("stringValue" in entry) return entry.stringValue;
  if ("booleanValue" in entry) return entry.booleanValue;
  if ("integerValue" in entry) return Number(entry.integerValue);
  if ("doubleValue" in entry) return entry.doubleValue;
  if ("timestampValue" in entry) return Date.parse(String(entry.timestampValue));
  if ("arrayValue" in entry) {
    const values = (entry.arrayValue as { values?: unknown[] }).values ?? [];
    return values.map(plain);
  }
  if ("mapValue" in entry) {
    return plainFields((entry.mapValue as { fields?: Record<string, unknown> }).fields ?? {});
  }
  return stored;
}

export function plainFields(stored: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(stored).map(([key, entry]) => [key, plain(entry)]));
}

function url(path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `http://${firestoreHost()}/v1/projects/${project}/databases/(default)/documents/${encoded}`;
}

/** A document as plain values, or null when it does not exist. */
export async function readRecord(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(url(path), { headers: OWNER });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore emulator read failed (HTTP ${response.status}).`);
  const body = (await response.json()) as { fields?: Record<string, unknown> };
  return plainFields(body.fields ?? {});
}

/** The document ids in a collection, or [] when it has none. */
export async function listIds(path: string): Promise<string[]> {
  const response = await fetch(`${url(path)}?pageSize=300`, { headers: OWNER });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Firestore emulator list failed (HTTP ${response.status}).`);
  const body = (await response.json()) as { documents?: Array<{ name?: string }> };
  return (body.documents ?? []).flatMap((document) =>
    document.name ? [document.name.split("/").at(-1) ?? ""] : [],
  );
}

/** Every document in a collection, as plain values. */
export async function readCollection(path: string): Promise<Record<string, unknown>[]> {
  const ids = await listIds(path);
  const records = await Promise.all(ids.map((id) => readRecord(`${path}/${id}`)));
  return records.filter((record): record is Record<string, unknown> => record !== null);
}

/**
 * The account's one session once its outcome is saved. The screen shows the
 * outcome as the record is being written, so a spec that reads straight away
 * can see the record before the save lands.
 */
export async function finishedSession(uid: string): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const [record] = await readCollection(`users/${uid}/sessions`);
    if (record && typeof record.outcome === "string") return record;
    if (Date.now() > deadline) throw new Error("The session's outcome was never saved.");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Creates or replaces a document, past the security rules. */
export async function writeRecord(path: string, data: Record<string, unknown>): Promise<void> {
  const response = await fetch(url(path), {
    method: "PATCH",
    headers: OWNER,
    body: JSON.stringify({ fields: fields(data) }),
  });
  if (!response.ok) throw new Error(`Firestore emulator write failed (HTTP ${response.status}).`);
}

/** Sets some fields of a document and leaves the rest as they are. */
export async function patchRecord(path: string, data: Record<string, unknown>): Promise<void> {
  const mask = Object.keys(data)
    .map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`)
    .join("&");
  const response = await fetch(`${url(path)}?${mask}`, {
    method: "PATCH",
    headers: OWNER,
    body: JSON.stringify({ fields: fields(data) }),
  });
  if (!response.ok) throw new Error(`Firestore emulator patch failed (HTTP ${response.status}).`);
}

const MINUTE = 60_000;
const DAY = 86_400_000;

export interface SeedSession {
  id: string;
  goal?: string;
  /** When it ended, in milliseconds. */
  endedAt: number;
  minutes?: number;
  outcome?: "completed" | "not-completed" | "interrupted" | "technical-issue";
  place?: "on-screen" | "offline";
  mode?: "relaxed" | "focused" | "locked-in";
  verdict?: "done" | "unclear" | "not-done" | null;
  summary?: string | null;
  completionSource?: "buddy" | "user" | null;
  routineOccurrenceId?: string | null;
}

/** A finished session and its activity entry, as the app writes them. */
export async function seedSession(uid: string, session: SeedSession): Promise<void> {
  const minutes = session.minutes ?? 25;
  const outcome = session.outcome ?? "completed";
  const place = session.place ?? "on-screen";
  const mode = place === "offline" ? null : (session.mode ?? "focused");
  const startedAt = session.endedAt - minutes * MINUTE;
  const completed = outcome === "completed";
  const verdict = session.verdict === undefined ? (completed ? "done" : null) : session.verdict;
  const source =
    session.completionSource === undefined
      ? completed
        ? "buddy"
        : null
      : session.completionSource;
  await writeRecord(`users/${uid}/sessions/${session.id}`, {
    id: session.id,
    goal: session.goal ?? "Finish lesson 4",
    keyNames: [],
    place,
    mode,
    durationMinutes: minutes,
    routineOccurrenceId: session.routineOccurrenceId ?? null,
    planGiven: false,
    status: "finished",
    outcome,
    verdict,
    summary: session.summary === undefined ? "Worked through it." : session.summary,
    completionSource: source,
    extensionsMinutes: [],
    workedMinutes: minutes,
    offTaskNudges: 0,
    idleNudges: 0,
    technicalIssue: null,
    startedAt: new Date(startedAt),
    heartbeatAt: new Date(session.endedAt),
    endedAt: new Date(session.endedAt),
  });
  await writeRecord(`users/${uid}/activity/session-${session.id}`, {
    kind: `session-${outcome}`,
    at: new Date(session.endedAt),
    sessionId: session.id,
    outcome,
    place,
    mode,
    minutes,
    completionSource: source,
    verdict,
    planGiven: false,
    offTaskNudges: 0,
    idleNudges: 0,
    extensionsCount: 0,
    startedAt,
    issue: null,
    routineId: null,
    routineOccurrenceId: session.routineOccurrenceId ?? null,
  });
}

/** One completed 25-minute session on each of the last `days` days, today included. */
export async function seedDailySessions(uid: string, days: number, goal = "Finish lesson 4") {
  for (let index = 0; index < days; index += 1) {
    await seedSession(uid, {
      id: `day-${index}`,
      goal,
      endedAt: Date.now() - index * DAY - 30 * MINUTE,
    });
  }
}

export interface SeedRoutine {
  id: string;
  name: string;
  goal?: string;
  where?: "on-screen" | "offline";
  mode?: "relaxed" | "focused" | "locked-in";
  minutes?: number;
  /** The first start, in milliseconds; it repeats daily at that time. */
  firstStart: number;
  /** The account's recorded zone. */
  timeZone?: string;
  /** When the routine was created; before its first start by default. */
  createdAt?: number;
}

/** A daily routine whose occurrences start at `firstStart`'s wall-clock time. */
export async function seedRoutine(uid: string, routine: SeedRoutine): Promise<void> {
  const timeZone = routine.timeZone ?? "Africa/Lagos";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(routine.firstStart);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  const where = routine.where ?? "on-screen";
  await writeRecord(`users/${uid}/routines/${routine.id}`, {
    id: routine.id,
    name: routine.name,
    goal: routine.goal ?? routine.name,
    where,
    mode: where === "offline" ? null : (routine.mode ?? "relaxed"),
    minutes: routine.minutes ?? 25,
    keyNames: where === "offline" ? [] : ["notes"],
    schedule: {
      rule: "FREQ=DAILY",
      start: `${part("year")}-${part("month")}-${part("day")}`,
      time: `${part("hour")}:${part("minute")}`,
      timeZone,
    },
    createdAt: new Date(routine.createdAt ?? routine.firstStart - 60 * MINUTE),
    updatedAt: null,
    deletedAt: null,
    pinned: null,
  });
}

/** The start of the current minute: a routine seeded here is due right now. */
export function thisMinute(now = Date.now()): number {
  return Math.floor(now / MINUTE) * MINUTE;
}
