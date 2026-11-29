import { createFileRoute } from "@tanstack/react-router";
import { HERO_ART } from "../landing/hero-art";
import { LandingPage } from "../landing-page/LandingPage";
import { pageHead } from "../landing-page/site-head";

export const Route = createFileRoute("/")({
  head: () => {
    const head = pageHead({
      title: "Dakoro · Someone beside you while you work",
      description:
        "Dakoro is a focus buddy in your browser. Say what you're doing, and Buddy keeps you company, nudges you when you drift, and checks in at the end. Your screen never leaves your computer.",
      path: "",
    });
    const hero = HERO_ART["hero-1-desk-night"];
    return {
      ...head,
      links: [
        ...head.links,
        {
          rel: "preload",
          as: "image",
          type: "image/avif",
          imagesizes: "100vw",
          imagesrcset: hero.avifSrcset,
          fetchpriority: "high",
        },
      ],
    };
  },
  component: LandingPage,
});
