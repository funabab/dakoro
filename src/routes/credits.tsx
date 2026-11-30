import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "../features/landing/site-head";
import { CreditsPage } from "../features/legal/CreditsPage";

export const Route = createFileRoute("/credits")({
  head: () =>
    pageHead({
      title: "Dakoro · Credits",
      description:
        "The artists, fonts, emoji and open-source software Dakoro is made with, and their licences.",
      path: "/credits",
    }),
  component: CreditsPage,
});
