import { z } from "zod";

/**
 * Every environment variable Dakoro reads. Developer settings have defaults
 * (PRD Appendix A, TECH-STACK 9); Firebase values have none and must be set.
 * The same schema runs at build time (vite.config.ts) and at app start
 * (runtime.ts), so a missing or invalid value never ships quietly.
 */
const required = z.string().trim().min(1, "is required");
const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);
const flag = (fallback: boolean) =>
  z
    .enum(["true", "false"])
    .default(fallback ? "true" : "false")
    .transform((value) => value === "true");
const hostPort = (fallback: string) =>
  z
    .string()
    .trim()
    .regex(/^[\w.-]+:\d{2,5}$/, "must be host:port")
    .default(fallback);

export const envSchema = z.object({
  // Firebase web config: public identifiers, not secrets.
  VITE_FIREBASE_API_KEY: required,
  VITE_FIREBASE_AUTH_DOMAIN: required,
  VITE_FIREBASE_PROJECT_ID: required,
  VITE_FIREBASE_STORAGE_BUCKET: required,
  VITE_FIREBASE_MESSAGING_SENDER_ID: required,
  VITE_FIREBASE_APP_ID: required,

  // App Check, attached to cloud AI Logic calls only.
  VITE_RECAPTCHA_SITE_KEY: required,
  VITE_APPCHECK_PROVIDER: z.enum(["enterprise", "v3"]).default("enterprise"),
  VITE_APPCHECK_DEBUG: flag(false),

  // Local development against the Firebase Emulator Suite. The hosts are set
  // by `pnpm test:e2e` when a worktree shifts its emulator ports; the defaults
  // are the project's usual ports.
  VITE_USE_EMULATORS: flag(false),
  VITE_AUTH_EMULATOR_HOST: hostPort("127.0.0.1:9099"),
  VITE_FIRESTORE_EMULATOR_HOST: hostPort("127.0.0.1:8080"),

  // Build-time switch for the deterministic e2e fakes (?fakeChecks=,
  // ?fakeSession=, ...). Development and tests always have them; a
  // production build must never set it, and CI checks its dist for them.
  VITE_E2E_FAKES: flag(false),

  // Cloud judge model (the on-device model, Gemini Nano, is fixed).
  VITE_JUDGE_MODEL: required.default("gemini-3.5-flash-lite"),

  // Screen watching and nudges.
  VITE_IDLE_NUDGE_SECONDS: positiveInt(120),
  VITE_FOCUSED_OFF_TASK_SECONDS: positiveInt(120),
  VITE_LOCKED_IN_OFF_TASK_FRAMES: positiveInt(5),
  VITE_LOCKED_IN_OFF_TASK_SECONDS: positiveInt(60),
  VITE_STILL_FRAME_INTERVAL_SECONDS: positiveInt(30),
  VITE_CHANGE_CHECK_INTERVAL_MS: positiveInt(1000),
  VITE_CHANGE_THRESHOLD_PERCENT: z.coerce.number().positive().max(100).default(2),

  // Session length and end-of-session timing.
  VITE_MAX_SESSION_MINUTES: positiveInt(180),
  VITE_SESSION_CAP_MINUTES: positiveInt(240),
  VITE_END_PROMPT_REMINDER_SECONDS: positiveInt(300),
  VITE_END_PROMPT_INTERRUPT_SECONDS: positiveInt(60),
  VITE_HEARTBEAT_SECONDS: positiveInt(60),
  VITE_HEARTBEAT_TIMEOUT_SECONDS: positiveInt(180),
  VITE_JUDGE_TIMEOUT_SECONDS: positiveInt(30),
  // A liveness bound for every other awaited injected call.
  VITE_CALL_TIMEOUT_SECONDS: positiveInt(30),
  // Failed saves before the heartbeat stops and the stale rule frees the slot.
  VITE_SAVE_MAX_ATTEMPTS: positiveInt(5),

  // Routines, voice and awards.
  VITE_JOIN_WINDOW_MINUTES: positiveInt(10),
  VITE_SPOKEN_REPLY_LIMIT_SECONDS: positiveInt(30),
  VITE_AWARD_MIN_SESSION_MINUTES: positiveInt(10),

  // Avatar styles whose DiceBear licence (CC BY 4.0) requires a credit in the
  // app. They stay out of the picker until the credits page exists; the
  // runtime also allows them in development (TECH-STACK 4).
  VITE_BUDDY_CC_BY_STYLES: flag(false),

  // Time zone changes (PRD 9.15). Must match timeZoneChangeDays() in firestore.rules,
  // which can't read settings: change both and push; CI redeploys the rules (TECH-STACK 8.1).
  VITE_TIME_ZONE_CHANGE_DAYS: positiveInt(30),
});

export type Env = z.infer<typeof envSchema>;

/** Parses raw environment values, throwing one readable error that lists every problem. */
export function parseEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (result.success) return result.data;
  const problems = result.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(
    `Invalid environment configuration:\n${problems}\nSee .env.example for every variable.`,
  );
}
