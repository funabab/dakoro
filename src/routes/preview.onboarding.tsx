import { createFileRoute, notFound } from "@tanstack/react-router";
import { lazy } from "react";

/**
 * Dev-only design slice for the onboarding and sign-in screens
 * (`?screen=…&state=…`). Production builds omit the module and the route
 * renders the not-found placeholder, like /design-system.
 */
export const Route = createFileRoute("/preview/onboarding")({
  ssr: false,
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      throw notFound();
    }
  },
  component: import.meta.env.DEV
    ? lazy(() => import("../app/preview/OnboardingPreview"))
    : undefined,
  wrapInSuspense: import.meta.env.DEV,
});
