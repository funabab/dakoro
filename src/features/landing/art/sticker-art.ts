/**
 * Sticker landing art entries. Import this module (not `./art`) when
 * only sticker images are needed, so other groups stay out of the chunk.
 *
 * Generated files live under `src/assets/landing/` (see TECH-STACK 15).
 * Regenerate the images with `node scripts/build-landing-art.mjs --src <art-dir>`.
 */

import eriCheerWebp256 from "../../../assets/landing/stickers/eri-cheer-256w.webp?no-inline";
import eriCheerWebp512 from "../../../assets/landing/stickers/eri-cheer-512w.webp?no-inline";
import eriPointWebp256 from "../../../assets/landing/stickers/eri-point-256w.webp?no-inline";
import eriPointWebp512 from "../../../assets/landing/stickers/eri-point-512w.webp?no-inline";
import eriSleepWebp256 from "../../../assets/landing/stickers/eri-sleep-256w.webp?no-inline";
import eriSleepWebp512 from "../../../assets/landing/stickers/eri-sleep-512w.webp?no-inline";
import eriThinkWebp256 from "../../../assets/landing/stickers/eri-think-256w.webp?no-inline";
import eriThinkWebp512 from "../../../assets/landing/stickers/eri-think-512w.webp?no-inline";
import eriWaveWebp256 from "../../../assets/landing/stickers/eri-wave-256w.webp?no-inline";
import eriWaveWebp512 from "../../../assets/landing/stickers/eri-wave-512w.webp?no-inline";
import type { DecorativeArtEntry } from "./art";

/** Stable ids of the sticker landing art. */
export type StickerArtId = "eri-wave" | "eri-think" | "eri-sleep" | "eri-cheer" | "eri-point";

/** Every sticker landing art asset by stable id. */
export const STICKER_ART: Record<StickerArtId, DecorativeArtEntry> = {
  "eri-wave": {
    kind: "decorative",
    id: "eri-wave",
    width: 512,
    height: 512,
    webpSrcset: `${eriWaveWebp256} 256w, ${eriWaveWebp512} 512w`,
    src: eriWaveWebp512,
    alt: "",
  },
  "eri-think": {
    kind: "decorative",
    id: "eri-think",
    width: 512,
    height: 512,
    webpSrcset: `${eriThinkWebp256} 256w, ${eriThinkWebp512} 512w`,
    src: eriThinkWebp512,
    alt: "",
  },
  "eri-sleep": {
    kind: "decorative",
    id: "eri-sleep",
    width: 512,
    height: 512,
    webpSrcset: `${eriSleepWebp256} 256w, ${eriSleepWebp512} 512w`,
    src: eriSleepWebp512,
    alt: "",
  },
  "eri-cheer": {
    kind: "decorative",
    id: "eri-cheer",
    width: 512,
    height: 512,
    webpSrcset: `${eriCheerWebp256} 256w, ${eriCheerWebp512} 512w`,
    src: eriCheerWebp512,
    alt: "",
  },
  "eri-point": {
    kind: "decorative",
    id: "eri-point",
    width: 512,
    height: 512,
    webpSrcset: `${eriPointWebp256} 256w, ${eriPointWebp512} 512w`,
    src: eriPointWebp512,
    alt: "",
  },
};
