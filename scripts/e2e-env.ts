// The developer settings the end-to-end server runs with (TECH-STACK 11).
//
// The specs drive the real app, so anything that takes minutes for a user
// would take minutes in a test. These are the app's own developer settings
// (PRD Appendix A, TECH-STACK 9), shortened: the same code runs, on a faster
// schedule. Nothing here switches the app into a different mode.
//
// `playwright.config.ts` passes them to the dev server, and
// `scripts/e2e-build.mjs` bakes them into the build CI serves.
export const e2eDeveloperSettings: Record<string, string> = {
  // An off-task nudge after two seconds instead of two minutes (Focused) or
  // one minute (Locked in), so a spec can watch a real nudge appear.
  VITE_FOCUSED_OFF_TASK_SECONDS: "2",
  VITE_LOCKED_IN_OFF_TASK_SECONDS: "2",
  VITE_LOCKED_IN_OFF_TASK_FRAMES: "3",
  // Read the (test) screen often, so a change of what is on it shows soon.
  VITE_STILL_FRAME_INTERVAL_SECONDS: "1",
  VITE_CHANGE_CHECK_INTERVAL_MS: "250",
  // App Check's debug provider: the cloud judge's token comes from a token
  // exchange the specs answer, not from reCAPTCHA.
  VITE_APPCHECK_DEBUG: "true",
};
