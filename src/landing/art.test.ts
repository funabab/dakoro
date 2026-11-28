import { describe, expect, it } from "vitest";
import { LANDING_ART, type LandingArtEntry } from "./art";

/** Paintings shown large: hero montage, sections and the CTA band. */
const PAINTING_IDS = [
  "hero-1-desk-night",
  "hero-2-cooking",
  "hero-3-homework",
  "hero-4-stretch",
  "hero-5-cheer",
  "step-1-say",
  "step-2-work",
  "step-3-done",
  "privacy",
  "cta-dusk",
];

const entries = Object.values(LANDING_ART);

describe("landing art manifest", () => {
  it("covers every approved asset exactly once", () => {
    expect(entries).toHaveLength(35);
    const ids = entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of PAINTING_IDS) {
      expect(ids).toContain(id);
    }
  });

  it.each(entries)("gives $id dimensions, its formats and a fallback", (entry: LandingArtEntry) => {
    expect(entry.width).toBeGreaterThan(0);
    expect(entry.height).toBeGreaterThan(0);
    expect(entry.webpSrcset).toMatch(/\.webp \d+w/);
    expect(entry.src).toMatch(/\.webp$/);
    expect(entry.src.length).toBeGreaterThan(0);
    // Paintings ship AVIF + WebP; decorative stickers and icons are WebP
    // with alpha only (TECH-STACK 15).
    if (entry.decorative) {
      expect(entry.avifSrcset).toBe("");
    } else {
      expect(entry.avifSrcset).toMatch(/\.avif \d+w/);
    }
  });

  it.each(entries)("gives $id alt text or marks it decorative", (entry: LandingArtEntry) => {
    if (entry.decorative) {
      expect(entry.alt).toBe("");
    } else {
      expect(entry.alt.length).toBeGreaterThan(0);
      expect(entry.alt).not.toMatch(/\bimage\b/i);
    }
  });

  it("marks only stickers and icons decorative", () => {
    const decorative = entries.filter((entry) => entry.decorative).map((entry) => entry.id);
    expect(decorative).toHaveLength(25);
    for (const entry of entries.filter((entry) => !entry.decorative)) {
      expect(PAINTING_IDS).toContain(entry.id);
    }
  });

  it.each(PAINTING_IDS)("gives %s a low-quality placeholder", (id) => {
    const placeholder = LANDING_ART[id]?.placeholder;
    expect(placeholder).toMatch(/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/);
  });
});
