import {
  type ActivityDraft,
  activityItem,
  extensionActivity,
  extensionActivityId,
  sessionActivity,
  sessionActivityId,
} from "./activity";
import { AWARDS, awardById, nextTarget } from "./catalog";
import { isIsoDay, isoDay, resolveTimeZone, todayIn, type ZoneLike, zoneAt } from "./dates";
import { type AwardChangeKind, computeAwards, pendingAwardChanges } from "./evaluate";
import { createFirestoreProgressStore } from "./firestore-progress";
import type { NewActivityEntry, ProgressStore } from "./store";
import {
  checkInSummary,
  countCompletedDays,
  currentStreak,
  doneToday,
  longestStreak,
} from "./streak";
import type {
  ActivityItem,
  ActivityPage,
  ActivityPageResult,
  AwardCelebration,
  AwardEvaluation,
  AwardHistory,
  AwardRecord,
  AwardTrigger,
  AwardView,
  CheckInRange,
  CheckInSummary,
  ProgressProfile,
  ProgressSession,
  StoredActivityEntry,
  StreakSummary,
  UnseenAward,
} from "./types";
import { TIER_LABEL, tierRank } from "./types";

/**
 * The typed progress API the dashboard and the session end call (PRD 9.3,
 * 9.12-9.14). It reads through a `ProgressStore` and does every calculation
 * itself, so the UI never counts sessions or streaks.
 *
 * `now` must be the app's trusted clock (`createTrustedClock().now`,
 * TECH-STACK 8.1). It only decides which day "today" is; every stored time
 * comes from the server. When the caller already knows today (the dashboard
 * has it), pass `today` to `readCheckIns` and the device clock is not read.
 */

export interface ProgressApiOptions {
  store?: ProgressStore;
  /** The trusted clock's now, in milliseconds. Defaults to `Date.now`. */
  now?: () => number;
  /** `VITE_AWARD_MIN_SESSION_MINUTES`, 10 by default (PRD B.1). */
  minSessionMinutes?: number;
  /** Ids for entries that are not deterministic (extensions, routine edits). */
  newId?: () => string;
}

/**
 * How long a tab's claim on an award's celebration lasts without being
 * renewed. The tab showing the award renews it well inside this; a tab that
 * was closed stops renewing, and after this long another tab may take the
 * award over, so a celebration is never lost with the tab that held it.
 */
export const AWARD_CLAIM_LEASE_MS = 90_000;

export interface ProgressApi {
  readActivity(page?: ActivityPage): Promise<ActivityPageResult>;
  /** Every finished session, for the activity screen's goals and records. */
  readSessions(): Promise<ProgressSession[]>;
  readCheckIns(range?: CheckInRange): Promise<CheckInSummary>;
  readStreak(): Promise<StreakSummary>;
  readAwards(): Promise<AwardView[]>;
  /** The days each award and tier was earned, from the activity log. */
  readAwardHistory(): Promise<AwardHistory>;
  readUnseenAward(): Promise<UnseenAward | null>;
  evaluateAwards(trigger: AwardTrigger): Promise<AwardEvaluation>;
  markAwardsSeen(awardIds?: readonly string[]): Promise<void>;
  /**
   * Claims the celebration of these unseen awards for one tab and returns
   * the ids it holds (PRD 9.14: each award is celebrated once). A claim
   * lasts `AWARD_CLAIM_LEASE_MS` unless it is renewed by claiming again.
   */
  claimAwards(awardIds: readonly string[], holder: string): Promise<string[]>;
  /**
   * Logs one finished session once, after its record is saved: its outcome
   * and each extension it had (PRD 9.12).
   */
  recordSessionActivity(sessionId: string, extra?: { routineId?: string | null }): Promise<void>;
  /** Appends anything else, such as extensions and routine events. */
  appendActivity(entries: readonly ActivityDraft[]): Promise<void>;
}

const DEFAULT_CHECK_IN_DAYS = 126;
const MAX_CHECK_IN_DAYS = 365;
const DEFAULT_ACTIVITY_LIMIT = 25;
const MAX_ACTIVITY_LIMIT = 100;

function fallbackId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return random;
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function awardView(awardId: string, record: AwardRecord | undefined): AwardView {
  const award = awardById(awardId);
  if (!award) throw new Error(`Unknown award: ${awardId}`);
  const progress = record?.progress ?? 0;
  const tier = record?.tier ?? null;
  const earned = record?.earnedAt != null;
  return {
    id: award.id,
    title: award.title,
    set: award.set,
    tier,
    rank: tierRank(tier),
    earned,
    progress,
    target: nextTarget(award, progress),
    unit: award.unit ?? null,
    steps: award.steps ?? null,
    unseen: earned && record?.seenAt === null,
  };
}

/** The recorded zone with the zones it replaced (PRD 9.15). */
export function profileZones(profile: ProgressProfile): ZoneLike {
  const zone = resolveTimeZone(profile.timeZone);
  const history = profile.zoneHistory ?? [];
  return history.length === 0 ? zone : { zone, history };
}

function celebrationFor(change: {
  award: { id: string; title: string };
  tier: AwardRecord["tier"];
  change: AwardChangeKind | null;
}): AwardCelebration | null {
  if (change.change !== "earned" && change.change !== "upgraded") return null;
  return {
    awardId: change.award.id,
    title: change.award.title,
    tier: change.tier,
    change: change.change,
  };
}

export function createProgressApi(options: ProgressApiOptions = {}): ProgressApi {
  if (!options.store) {
    throw new Error("createProgressApi needs a store; use defaultProgressApi() for Firestore.");
  }
  const store = options.store;
  const now = options.now ?? (() => Date.now());
  const minSessionMinutes = options.minSessionMinutes ?? 10;
  const newId = options.newId ?? fallbackId;

  async function readProfile(): Promise<ProgressProfile> {
    return store.readProfile();
  }

  async function readSessions(): Promise<ProgressSession[]> {
    return store.readSessions();
  }

  /**
   * The log entries one finished session owes (PRD 9.12): its outcome, and
   * one entry for each extension it had. The ids are made from the session,
   * so logging the same session again adds nothing.
   */
  function entriesFor(
    session: ProgressSession,
    extra: { routineId?: string | null } = {},
  ): NewActivityEntry[] {
    const entry = sessionActivity(session, { routineId: extra.routineId ?? null });
    return [
      ...session.extensionsMinutes.map((minutes, index) => ({
        ...extensionActivity(session.id, minutes, extensionActivityId(session.id, index)),
        id: extensionActivityId(session.id, index),
      })),
      { ...entry, id: entry.id ?? sessionActivityId(session.id) },
    ];
  }

  async function recordSession(
    sessionId: string,
    extra: { routineId?: string | null } = {},
  ): Promise<void> {
    const session = await store.readSession(sessionId);
    if (!session) return;
    await store.appendActivity(entriesFor(session, extra));
  }

  /**
   * Logs every finished session the log doesn't have yet. A session is
   * logged when its tab saves it, but not every session ends in its tab: one
   * that another device settled as Interrupted after a crash, or whose tab
   * closed between the save and the log, would otherwise never appear in the
   * activity log. Returns the entries it added, so the caller can count them.
   */
  async function logMissingSessions(
    sessions: readonly ProgressSession[],
    activity: readonly StoredActivityEntry[],
  ): Promise<NewActivityEntry[]> {
    const logged = new Set(activity.map((entry) => entry.id));
    const missing = sessions
      .filter((session) => !logged.has(sessionActivityId(session.id)))
      .flatMap((session) => entriesFor(session));
    if (missing.length > 0) await store.appendActivity(missing);
    return missing;
  }

  return {
    async readActivity(page = {}) {
      const limit = clamp(page.limit ?? DEFAULT_ACTIVITY_LIMIT, 1, MAX_ACTIVITY_LIMIT);
      const result = await store.readActivityPage({ before: page.before, limit });
      return {
        items: result.items,
        nextBefore: result.nextBefore,
      } satisfies ActivityPageResult;
    },

    async readSessions() {
      return readSessions();
    },

    async readCheckIns(range = {}) {
      const [sessions, profile] = await Promise.all([
        range.sessions ?? readSessions(),
        readProfile(),
      ]);
      const zone = profileZones(profile);
      const today = range.today && isIsoDay(range.today) ? range.today : todayIn(now(), zone);
      const days = clamp(range.days ?? DEFAULT_CHECK_IN_DAYS, 0, MAX_CHECK_IN_DAYS);
      return checkInSummary(sessions, zone, today, days, now());
    },

    async readStreak() {
      const [sessions, profile] = await Promise.all([readSessions(), readProfile()]);
      const zone = profileZones(profile);
      const today = todayIn(now(), zone);
      const counts = countCompletedDays(sessions, zone);
      return {
        current: currentStreak(counts, today),
        longest: longestStreak(counts),
        doneToday: doneToday(counts, today),
        today,
      } satisfies StreakSummary;
    },

    async readAwards() {
      const records = await store.readAwards();
      const byId = new Map(records.map((record) => [record.id, record]));
      return AWARDS.map((award) => awardView(award.id, byId.get(award.id)));
    },

    async readAwardHistory() {
      const [activity, profile] = await Promise.all([store.readActivity(), readProfile()]);
      const zones = profileZones(profile);
      return {
        timeZone: zoneAt(zones, now()),
        zones,
        items: activity
          .filter(
            (entry): entry is StoredActivityEntry & { awardId: string } =>
              entry.kind === "award" && typeof entry.awardId === "string",
          )
          .map((entry) => ({
            awardId: entry.awardId,
            tier: entry.tier ?? null,
            day: isoDay(entry.at, zones),
          })),
      } satisfies AwardHistory;
    },

    async readUnseenAward() {
      const records = await store.readAwards();
      const unseen = records
        .filter((record) => record.earnedAt !== null && record.seenAt === null)
        .sort((a, b) => (a.earnedAt ?? 0) - (b.earnedAt ?? 0));
      const first = unseen[0];
      if (!first) return null;
      return {
        awardId: first.id,
        title: awardById(first.id)?.title ?? "Achievement",
        tier: first.tier,
        earnedAt: first.earnedAt as number,
      } satisfies UnseenAward;
    },

    async evaluateAwards(trigger) {
      // A session trigger also makes sure its own log entry exists. The
      // write is idempotent, so a retry or a second evaluation is harmless.
      if (trigger.kind === "session") {
        await recordSession(trigger.sessionId, { routineId: trigger.routineId ?? null });
      }
      const [sessions, firstActivity, routines, profile, awards] = await Promise.all([
        readSessions(),
        store.readActivity(),
        store.readRoutines(),
        readProfile(),
        store.readAwards(),
      ]);
      // The awards are worked out from the log, so the log is made whole
      // first: a session that never reached it is added now (PRD 9.12).
      const added = await logMissingSessions(sessions, firstActivity);
      const activity = added.length > 0 ? await store.readActivity() : firstActivity;
      const computed = computeAwards({
        sessions,
        activity,
        routines,
        profile,
        minSessionMinutes,
        awards,
      });
      const changes = pendingAwardChanges(computed, awards);
      const applied = changes.length > 0 ? await store.writeAwards(changes) : [];
      const celebrated = applied
        .map((change) =>
          celebrationFor({
            award: { id: change.award.id, title: change.award.title },
            tier: change.tier,
            change: change.change,
          }),
        )
        .filter((value): value is AwardCelebration => value !== null);
      return {
        trigger,
        celebrated,
        changed: applied.map((change) => change.award.id),
      } satisfies AwardEvaluation;
    },

    async markAwardsSeen(awardIds) {
      await store.markAwardsSeen(awardIds);
    },

    async claimAwards(awardIds, holder) {
      return store.claimAwards(awardIds, holder, { now: now(), leaseMs: AWARD_CLAIM_LEASE_MS });
    },

    recordSessionActivity: recordSession,

    async appendActivity(entries) {
      const filled: NewActivityEntry[] = entries.map((entry) => ({
        ...entry,
        id: entry.id ?? newId(),
      }));
      if (filled.length > 0) await store.appendActivity(filled);
    },
  };
}

/**
 * The default API over Firestore. There is no singleton API: every call
 * builds one from the latest options, so a `{ now }` passed later (the app
 * start handing over the trusted clock) is never silently dropped for the
 * rest of the session. The Firestore store itself is shared.
 */
let defaultStore: ProgressStore | null = null;
let defaultOptions: Omit<ProgressApiOptions, "store"> = {};

export function defaultProgressApi(options: Omit<ProgressApiOptions, "store"> = {}): ProgressApi {
  defaultOptions = { ...defaultOptions, ...options };
  defaultStore ??= createFirestoreProgressStore();
  return createProgressApi({ ...defaultOptions, store: defaultStore });
}

/** Turns a tier into the label the celebration shows. */
export function celebrationLabel(celebration: AwardCelebration): string {
  return celebration.tier
    ? `${celebration.title} · ${TIER_LABEL[celebration.tier]}`
    : celebration.title;
}

/** The row the activity list shows, for a store that returns raw entries. */
export function toActivityItems(entries: readonly StoredActivityEntry[]): ActivityItem[] {
  return entries.map(activityItem);
}

/*
 * The names the dashboard's data seams use (PRD 9.3). They share one default
 * Firestore store, and each call takes the latest options. Call
 * `defaultProgressApi({ now: trustedClock.now })` once at app start so every
 * later "today" comes from the trusted clock (TECH-STACK 8.1).
 */
export const readActivity = (page?: ActivityPage) => defaultProgressApi().readActivity(page);
export const readSessions = () => defaultProgressApi().readSessions();
export const readCheckIns = (range?: CheckInRange) => defaultProgressApi().readCheckIns(range);
export const readStreak = () => defaultProgressApi().readStreak();
export const readAwards = () => defaultProgressApi().readAwards();
export const readAwardHistory = () => defaultProgressApi().readAwardHistory();
export const readUnseenAward = () => defaultProgressApi().readUnseenAward();
export const evaluateAwards = (trigger: AwardTrigger) =>
  defaultProgressApi().evaluateAwards(trigger);
export const markAwardsSeen = (awardIds?: readonly string[]) =>
  defaultProgressApi().markAwardsSeen(awardIds);
