/**
 * The owner-approved landing art, as web-optimised responsive images.
 *
 * This module holds the shared entry types, the literal id unions and the
 * combined map. Import a per-group module (`./hero-art`, `./section-art`,
 * `./sticker-art`, `./icon-art`) when only that group is needed, so the
 * other groups' files stay out of the chunk.
 *
 * Generated files live under `src/assets/landing/` (see TECH-STACK 15);
 * every asset import carries `?no-inline`, so Vite always emits hashed
 * files instead of inlining small ones as base64. Regenerate the images
 * with `node scripts/build-landing-art.mjs --src <art-dir>`.
 */
import { HERO_ART, type HeroArtId } from "./hero-art";
import { ICON_ART, type IconArtId } from "./icon-art";
import { SECTION_ART, type SectionArtId } from "./section-art";
import { STICKER_ART, type StickerArtId } from "./sticker-art";

/** Every landing art asset id. Misspelled ids fail to type-check. */
export type LandingArtId = HeroArtId | SectionArtId | StickerArtId | IconArtId;

/** A scene painting: AVIF + WebP srcsets, alt text and a placeholder. */
export interface SceneArtEntry {
  readonly kind: "scene";
  readonly id: HeroArtId | SectionArtId;
  /** Intrinsic dimensions of the largest variant (aspect ratio). */
  readonly width: number;
  readonly height: number;
  /** Width-described srcsets, AVIF first with WebP as the fallback format. */
  readonly avifSrcset: string;
  readonly webpSrcset: string;
  /** Fallback src: the largest WebP variant. */
  readonly src: string;
  /** Plain-language alt text; scene alts name Eri, the mascot. */
  readonly alt: string;
  /** Tiny blurred placeholder shown before the image loads. */
  readonly placeholder: string;
}

/** A decorative sticker or icon: WebP with alpha, no alt text. */
export interface DecorativeArtEntry {
  readonly kind: "decorative";
  readonly id: StickerArtId | IconArtId;
  /** Intrinsic dimensions of the largest variant (aspect ratio). */
  readonly width: number;
  readonly height: number;
  /** Width-described WebP srcset (alpha preserved). */
  readonly webpSrcset: string;
  /** Fallback src: the largest WebP variant. */
  readonly src: string;
  readonly alt: "";
}

export type LandingArtEntry = SceneArtEntry | DecorativeArtEntry;

export type { HeroArtId, IconArtId, SectionArtId, StickerArtId };
export { HERO_ART, ICON_ART, SECTION_ART, STICKER_ART };

/** Every landing art asset by stable id. Prefer the per-group maps above. */
export const LANDING_ART: Record<LandingArtId, LandingArtEntry> = {
  ...HERO_ART,
  ...SECTION_ART,
  ...STICKER_ART,
  ...ICON_ART,
};
