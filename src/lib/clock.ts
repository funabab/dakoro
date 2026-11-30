import { env } from "~/config/runtime";
import { defaultProgressApi, type ProgressApi } from "~/lib/progress";
import { createTrustedClock } from "~/lib/session/trusted-time";

/**
 * The app's one trusted clock (TECH-STACK 8.1). Its first sync costs three
 * HEAD requests, so the dashboard, the routines page, Settings and the
 * app-open catch-up share it instead of each paying for their own. `now()` is
 * the server's time once a sync has landed and the device's until then; it
 * only decides what "today" and "due now" mean. Every stored time still comes
 * from Firestore's servers.
 */
const clock = createTrustedClock();

export const appClock = {
  now: () => clock.now(),
  sync: () => clock.sync(),
  isSynced: () => clock.isSynced(),
};

/**
 * The progress API on the trusted clock, with the developers' award minimum
 * (PRD B.1). Every screen asks through this, so no read falls back to the
 * device clock or the default minimum by accident.
 */
export function appProgressApi(): ProgressApi {
  const api = defaultProgressApi({
    now: appClock.now,
    minSessionMinutes: env.VITE_AWARD_MIN_SESSION_MINUTES,
  });
  return {
    ...api,
    // One awards check at a time on a page. The app-open check, a session's
    // end and a new routine can all ask within the same moment; two checks
    // working out the same award at once made one of them fail, or left it
    // unclear which of them had earned it.
    evaluateAwards(trigger) {
      const run = evaluating.catch(() => {}).then(() => api.evaluateAwards(trigger));
      evaluating = run;
      return run;
    },
  };
}

let evaluating: Promise<unknown> = Promise.resolve();
