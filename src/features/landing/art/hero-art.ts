/**
 * Hero landing art entries. Import this module (not `./art`) when
 * only hero images are needed, so other groups stay out of the chunk.
 *
 * Generated files live under `src/assets/landing/` (see TECH-STACK 15).
 * Regenerate the images with `node scripts/build-landing-art.mjs --src <art-dir>`.
 */

import hero1DeskNightAvif640 from "../../../assets/landing/hero/hero-1-desk-night-640w.avif?no-inline";
import hero1DeskNightWebp640 from "../../../assets/landing/hero/hero-1-desk-night-640w.webp?no-inline";

import hero1DeskNightAvif1024 from "../../../assets/landing/hero/hero-1-desk-night-1024w.avif?no-inline";
import hero1DeskNightWebp1024 from "../../../assets/landing/hero/hero-1-desk-night-1024w.webp?no-inline";
import hero1DeskNightAvif1600 from "../../../assets/landing/hero/hero-1-desk-night-1600w.avif?no-inline";
import hero1DeskNightWebp1600 from "../../../assets/landing/hero/hero-1-desk-night-1600w.webp?no-inline";
import hero2CookingAvif640 from "../../../assets/landing/hero/hero-2-cooking-640w.avif?no-inline";
import hero2CookingWebp640 from "../../../assets/landing/hero/hero-2-cooking-640w.webp?no-inline";
import hero2CookingAvif1024 from "../../../assets/landing/hero/hero-2-cooking-1024w.avif?no-inline";
import hero2CookingWebp1024 from "../../../assets/landing/hero/hero-2-cooking-1024w.webp?no-inline";
import hero2CookingAvif1600 from "../../../assets/landing/hero/hero-2-cooking-1600w.avif?no-inline";
import hero2CookingWebp1600 from "../../../assets/landing/hero/hero-2-cooking-1600w.webp?no-inline";
import hero3HomeworkAvif640 from "../../../assets/landing/hero/hero-3-homework-640w.avif?no-inline";
import hero3HomeworkWebp640 from "../../../assets/landing/hero/hero-3-homework-640w.webp?no-inline";
import hero3HomeworkAvif1024 from "../../../assets/landing/hero/hero-3-homework-1024w.avif?no-inline";
import hero3HomeworkWebp1024 from "../../../assets/landing/hero/hero-3-homework-1024w.webp?no-inline";
import hero3HomeworkAvif1600 from "../../../assets/landing/hero/hero-3-homework-1600w.avif?no-inline";
import hero3HomeworkWebp1600 from "../../../assets/landing/hero/hero-3-homework-1600w.webp?no-inline";
import hero4StretchAvif640 from "../../../assets/landing/hero/hero-4-stretch-640w.avif?no-inline";
import hero4StretchWebp640 from "../../../assets/landing/hero/hero-4-stretch-640w.webp?no-inline";
import hero4StretchAvif1024 from "../../../assets/landing/hero/hero-4-stretch-1024w.avif?no-inline";
import hero4StretchWebp1024 from "../../../assets/landing/hero/hero-4-stretch-1024w.webp?no-inline";
import hero4StretchAvif1600 from "../../../assets/landing/hero/hero-4-stretch-1600w.avif?no-inline";
import hero4StretchWebp1600 from "../../../assets/landing/hero/hero-4-stretch-1600w.webp?no-inline";
import hero5CheerAvif640 from "../../../assets/landing/hero/hero-5-cheer-640w.avif?no-inline";
import hero5CheerWebp640 from "../../../assets/landing/hero/hero-5-cheer-640w.webp?no-inline";
import hero5CheerAvif1024 from "../../../assets/landing/hero/hero-5-cheer-1024w.avif?no-inline";
import hero5CheerWebp1024 from "../../../assets/landing/hero/hero-5-cheer-1024w.webp?no-inline";
import hero5CheerAvif1600 from "../../../assets/landing/hero/hero-5-cheer-1600w.avif?no-inline";
import hero5CheerWebp1600 from "../../../assets/landing/hero/hero-5-cheer-1600w.webp?no-inline";
import type { SceneArtEntry } from "./art";
import { LANDING_PLACEHOLDERS } from "./placeholders.generated";

/** Stable ids of the hero landing art. */
export type HeroArtId =
  | "hero-1-desk-night"
  | "hero-2-cooking"
  | "hero-3-homework"
  | "hero-4-stretch"
  | "hero-5-cheer";

/** Every hero landing art asset by stable id. */
export const HERO_ART: Record<HeroArtId, SceneArtEntry> = {
  "hero-1-desk-night": {
    kind: "scene",
    id: "hero-1-desk-night",
    width: 1600,
    height: 900,
    avifSrcset: `${hero1DeskNightAvif640} 640w, ${hero1DeskNightAvif1024} 1024w, ${hero1DeskNightAvif1600} 1600w`,
    webpSrcset: `${hero1DeskNightWebp640} 640w, ${hero1DeskNightWebp1024} 1024w, ${hero1DeskNightWebp1600} 1600w`,
    src: hero1DeskNightWebp1600,
    alt: "A woman works at her laptop at night while Eri, Dakoro's mascot, sleeps curled on a stack of books",
    placeholder: LANDING_PLACEHOLDERS["hero-1-desk-night"],
  },
  "hero-2-cooking": {
    kind: "scene",
    id: "hero-2-cooking",
    width: 1600,
    height: 900,
    avifSrcset: `${hero2CookingAvif640} 640w, ${hero2CookingAvif1024} 1024w, ${hero2CookingAvif1600} 1600w`,
    webpSrcset: `${hero2CookingWebp640} 640w, ${hero2CookingWebp1024} 1024w, ${hero2CookingWebp1600} 1600w`,
    src: hero2CookingWebp1600,
    alt: "A silver-haired cook stirs a pot while Eri, Dakoro's mascot, holds a tiny timer on the spice shelf",
    placeholder: LANDING_PLACEHOLDERS["hero-2-cooking"],
  },
  "hero-3-homework": {
    kind: "scene",
    id: "hero-3-homework",
    width: 1600,
    height: 900,
    avifSrcset: `${hero3HomeworkAvif640} 640w, ${hero3HomeworkAvif1024} 1024w, ${hero3HomeworkAvif1600} 1600w`,
    webpSrcset: `${hero3HomeworkWebp640} 640w, ${hero3HomeworkWebp1024} 1024w, ${hero3HomeworkWebp1600} 1600w`,
    src: hero3HomeworkWebp1600,
    alt: "A student writes at a kitchen table while Eri, Dakoro's mascot, scribbles on separate paper beside them",
    placeholder: LANDING_PLACEHOLDERS["hero-3-homework"],
  },
  "hero-4-stretch": {
    kind: "scene",
    id: "hero-4-stretch",
    width: 1600,
    height: 900,
    avifSrcset: `${hero4StretchAvif640} 640w, ${hero4StretchAvif1024} 1024w, ${hero4StretchAvif1600} 1600w`,
    webpSrcset: `${hero4StretchWebp640} 640w, ${hero4StretchWebp1024} 1024w, ${hero4StretchWebp1600} 1600w`,
    src: hero4StretchWebp1600,
    alt: "A person stretches beside a sunlit window while Eri, Dakoro's mascot, waves from the desk",
    placeholder: LANDING_PLACEHOLDERS["hero-4-stretch"],
  },
  "hero-5-cheer": {
    kind: "scene",
    id: "hero-5-cheer",
    width: 1600,
    height: 902,
    avifSrcset: `${hero5CheerAvif640} 640w, ${hero5CheerAvif1024} 1024w, ${hero5CheerAvif1600} 1600w`,
    webpSrcset: `${hero5CheerWebp640} 640w, ${hero5CheerWebp1024} 1024w, ${hero5CheerWebp1600} 1600w`,
    src: hero5CheerWebp1600,
    alt: "A person and Eri, Dakoro's mascot, celebrate a finished checklist with scraps of confetti in the air",
    placeholder: LANDING_PLACEHOLDERS["hero-5-cheer"],
  },
};
