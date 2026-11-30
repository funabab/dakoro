import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "../features/landing/site-head";
import { PrivacyPage } from "../features/legal/PrivacyPage";

export const Route = createFileRoute("/privacy")({
  head: () =>
    pageHead({
      title: "Dakoro · Privacy",
      description:
        "Screenshots never leave your device. What Dakoro keeps, what goes to the cloud judge, and what never leaves your computer.",
      path: "/privacy",
    }),
  component: PrivacyPage,
});
