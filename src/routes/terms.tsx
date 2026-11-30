import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "../features/landing/site-head";
import { TermsPage } from "../features/legal/TermsPage";

export const Route = createFileRoute("/terms")({
  head: () =>
    pageHead({
      title: "Dakoro · Terms",
      description:
        "The short terms for using Dakoro: what it is, what to expect, and what not to use it for.",
      path: "/terms",
    }),
  component: TermsPage,
});
