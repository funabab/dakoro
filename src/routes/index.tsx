import { createFileRoute } from "@tanstack/react-router";
import { HERO_ART } from "../features/landing/art/hero-art";
import { LandingPage } from "../features/landing/LandingPage";
import { pageHead } from "../features/landing/site-head";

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
          imageSizes: "100vw",
          imageSrcSet: hero.avifSrcset,
          fetchPriority: "high",
        },
      ],
    };
  },
  component: LandingPage,
});
