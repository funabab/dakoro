/**
 * Section landing art entries. Import this module (not `./art`) when
 * only section images are needed, so other groups stay out of the chunk.
 *
 * Generated files live under `src/assets/landing/` (see TECH-STACK 15).
 * Regenerate the images with `node scripts/build-landing-art.mjs --src <art-dir>`.
 */

import ctaDuskAvif640 from "../../../assets/landing/sections/cta-dusk-640w.avif?no-inline";
import ctaDuskWebp640 from "../../../assets/landing/sections/cta-dusk-640w.webp?no-inline";

import ctaDuskAvif1024 from "../../../assets/landing/sections/cta-dusk-1024w.avif?no-inline";
import ctaDuskWebp1024 from "../../../assets/landing/sections/cta-dusk-1024w.webp?no-inline";
import ctaDuskAvif1600 from "../../../assets/landing/sections/cta-dusk-1600w.avif?no-inline";
import ctaDuskWebp1600 from "../../../assets/landing/sections/cta-dusk-1600w.webp?no-inline";
import ctaDuskAvif1913 from "../../../assets/landing/sections/cta-dusk-1913w.avif?no-inline";
import ctaDuskWebp1913 from "../../../assets/landing/sections/cta-dusk-1913w.webp?no-inline";
import privacyAvif480 from "../../../assets/landing/sections/privacy-480w.avif?no-inline";
import privacyWebp480 from "../../../assets/landing/sections/privacy-480w.webp?no-inline";
import privacyAvif800 from "../../../assets/landing/sections/privacy-800w.avif?no-inline";
import privacyWebp800 from "../../../assets/landing/sections/privacy-800w.webp?no-inline";
import privacyAvif1200 from "../../../assets/landing/sections/privacy-1200w.avif?no-inline";
import privacyWebp1200 from "../../../assets/landing/sections/privacy-1200w.webp?no-inline";
import step1SayAvif480 from "../../../assets/landing/sections/step-1-say-480w.avif?no-inline";
import step1SayWebp480 from "../../../assets/landing/sections/step-1-say-480w.webp?no-inline";
import step1SayAvif800 from "../../../assets/landing/sections/step-1-say-800w.avif?no-inline";
import step1SayWebp800 from "../../../assets/landing/sections/step-1-say-800w.webp?no-inline";
import step1SayAvif1200 from "../../../assets/landing/sections/step-1-say-1200w.avif?no-inline";
import step1SayWebp1200 from "../../../assets/landing/sections/step-1-say-1200w.webp?no-inline";
import step2WorkAvif480 from "../../../assets/landing/sections/step-2-work-480w.avif?no-inline";
import step2WorkWebp480 from "../../../assets/landing/sections/step-2-work-480w.webp?no-inline";
import step2WorkAvif800 from "../../../assets/landing/sections/step-2-work-800w.avif?no-inline";
import step2WorkWebp800 from "../../../assets/landing/sections/step-2-work-800w.webp?no-inline";
import step2WorkAvif1200 from "../../../assets/landing/sections/step-2-work-1200w.avif?no-inline";
import step2WorkWebp1200 from "../../../assets/landing/sections/step-2-work-1200w.webp?no-inline";
import step3DoneAvif480 from "../../../assets/landing/sections/step-3-done-480w.avif?no-inline";
import step3DoneWebp480 from "../../../assets/landing/sections/step-3-done-480w.webp?no-inline";
import step3DoneAvif800 from "../../../assets/landing/sections/step-3-done-800w.avif?no-inline";
import step3DoneWebp800 from "../../../assets/landing/sections/step-3-done-800w.webp?no-inline";
import step3DoneAvif1200 from "../../../assets/landing/sections/step-3-done-1200w.avif?no-inline";
import step3DoneWebp1200 from "../../../assets/landing/sections/step-3-done-1200w.webp?no-inline";
import type { SceneArtEntry } from "./art";
import { LANDING_PLACEHOLDERS } from "./placeholders.generated";

/** Stable ids of the section landing art. */
export type SectionArtId = "step-1-say" | "step-2-work" | "step-3-done" | "privacy" | "cta-dusk";

/** Every section landing art asset by stable id. */
export const SECTION_ART: Record<SectionArtId, SceneArtEntry> = {
  "step-1-say": {
    kind: "scene",
    id: "step-1-say",
    width: 1200,
    height: 900,
    avifSrcset: `${step1SayAvif480} 480w, ${step1SayAvif800} 800w, ${step1SayAvif1200} 1200w`,
    webpSrcset: `${step1SayWebp480} 480w, ${step1SayWebp800} 800w, ${step1SayWebp1200} 1200w`,
    src: step1SayWebp1200,
    alt: "A person speaks with chin in hand while Eri, Dakoro's mascot, listens with a small notepad",
    placeholder: LANDING_PLACEHOLDERS["step-1-say"],
  },
  "step-2-work": {
    kind: "scene",
    id: "step-2-work",
    width: 1200,
    height: 900,
    avifSrcset: `${step2WorkAvif480} 480w, ${step2WorkAvif800} 800w, ${step2WorkAvif1200} 1200w`,
    webpSrcset: `${step2WorkWebp480} 480w, ${step2WorkWebp800} 800w, ${step2WorkWebp1200} 1200w`,
    src: step2WorkWebp1200,
    alt: "A person focuses on a laptop while Eri, Dakoro's mascot, watches from a small round desk frame",
    placeholder: LANDING_PLACEHOLDERS["step-2-work"],
  },
  "step-3-done": {
    kind: "scene",
    id: "step-3-done",
    width: 1200,
    height: 900,
    avifSrcset: `${step3DoneAvif480} 480w, ${step3DoneAvif800} 800w, ${step3DoneAvif1200} 1200w`,
    webpSrcset: `${step3DoneWebp480} 480w, ${step3DoneWebp800} 800w, ${step3DoneWebp1200} 1200w`,
    src: step3DoneWebp1200,
    alt: "A person and Eri, Dakoro's mascot, review finished work as Eri raises a check-mark flag",
    placeholder: LANDING_PLACEHOLDERS["step-3-done"],
  },
  privacy: {
    kind: "scene",
    id: "privacy",
    width: 1200,
    height: 900,
    avifSrcset: `${privacyAvif480} 480w, ${privacyAvif800} 800w, ${privacyAvif1200} 1200w`,
    webpSrcset: `${privacyWebp480} 480w, ${privacyWebp800} 800w, ${privacyWebp1200} 1200w`,
    src: privacyWebp1200,
    alt: "Eri, Dakoro's mascot, hugs a padlock on top of a closed laptop beside a night light",
    placeholder: LANDING_PLACEHOLDERS.privacy,
  },
  "cta-dusk": {
    kind: "scene",
    id: "cta-dusk",
    width: 1913,
    height: 822,
    avifSrcset: `${ctaDuskAvif640} 640w, ${ctaDuskAvif1024} 1024w, ${ctaDuskAvif1600} 1600w, ${ctaDuskAvif1913} 1913w`,
    webpSrcset: `${ctaDuskWebp640} 640w, ${ctaDuskWebp1024} 1024w, ${ctaDuskWebp1600} 1600w, ${ctaDuskWebp1913} 1913w`,
    src: ctaDuskWebp1913,
    alt: "A person and Eri, Dakoro's mascot, walk down a winding path beneath a broad plum-and-apricot dusk sky",
    placeholder: LANDING_PLACEHOLDERS["cta-dusk"],
  },
};
