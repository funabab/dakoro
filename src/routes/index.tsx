import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "../landing-page/LandingPage";
import { pageHead } from "../landing-page/site-head";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead({
      title: "Dakoro · Someone beside you while you work",
      description:
        "Dakoro is a focus buddy in your browser. Say what you're doing, and Buddy keeps you company, nudges you when you drift, and checks in at the end. Your screen never leaves your computer.",
      path: "",
    }),
  component: LandingPage,
});
