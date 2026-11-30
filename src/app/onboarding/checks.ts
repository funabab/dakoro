import { createDeviceChecks } from "~/lib/device/device-checks";
import type { OnboardingChecks } from "./steps";

/**
 * The checks the app runs (PRD 9.1): always the real device checks. There is
 * no development or test switch in the app; tests pass their own checks to
 * `AppGateProvider`, and the end-to-end specs stand in for the browser's own
 * APIs instead (TECH-STACK 11).
 */
export function getOnboardingChecks(): OnboardingChecks {
  return createDeviceChecks();
}
