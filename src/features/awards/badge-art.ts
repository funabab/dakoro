/**
 * The owner-approved achievement badges, as web-optimised images.
 *
 * 76 composed medallions (twelve one-off awards in the teal ribbon, sixteen
 * tiered awards in bronze, silver, gold and diamond) and the 28 centre icons
 * that can stand alone in a list. Files live under `src/assets/badges/` as
 * `<award-id>-<tier>-<width>w.avif` and `.webp`, with the icons under
 * `icons/`; regenerate them with
 * `node scripts/build-badge-art.mjs --src <badge-art-dir>`.
 *
 * Every import carries `?no-inline`, so Vite emits hashed files instead of
 * inlining the small ones as base64 (see TECH-STACK 15). A locked award is
 * the same image, greyed by CSS (PRD B.10).
 */

const BADGE_FILES = import.meta.glob<string>("../../assets/badges/*.{avif,webp}", {
  eager: true,
  import: "default",
  query: "?no-inline",
});

const ICON_FILES = import.meta.glob<string>("../../assets/badges/icons/*.{avif,webp}", {
  eager: true,
  import: "default",
  query: "?no-inline",
});

/** The catalog's ids, in PRD Appendix B order. A test keeps it in step. */
export const BADGE_ART_IDS = [
  "first-anchor",
  "meet-buddy",
  "game-plan",
  "screen-time",
  "off-the-grid",
  "creature-of-habit",
  "safe-harbour",
  "try-them-all",
  "anchored",
  "deep-water",
  "buddy-noticed",
  "double-shift",
  "on-a-roll",
  "show-up",
  "weekend-warrior",
  "right-on-time",
  "never-miss",
  "routine-builder",
  "locked-in",
  "unbroken",
  "back-on-track",
  "second-wind",
  "hands-on",
  "early-bird",
  "night-owl",
  "long-haul",
  "marathon",
  "badge-collector",
] as const;

/** Stable ids of the badge set. Misspelled ids fail to type-check. */
export type BadgeArtId = (typeof BADGE_ART_IDS)[number];

/** The one-off rim (with its ribbon) or one of the four tiers. */
export const BADGE_TIERS = ["one-off", "bronze", "silver", "gold", "diamond"] as const;
export type BadgeTier = (typeof BADGE_TIERS)[number];

/** Awards with one badge, not a tier ladder (PRD B.2 and B.7). */
export const ONE_OFF_BADGES: ReadonlySet<BadgeArtId> = new Set<BadgeArtId>([
  "first-anchor",
  "meet-buddy",
  "game-plan",
  "screen-time",
  "off-the-grid",
  "creature-of-habit",
  "safe-harbour",
  "try-them-all",
  "early-bird",
  "night-owl",
  "long-haul",
  "marathon",
]);

/** Badges are shown at 40 to 128 CSS pixels; 256 covers the largest at 2x. */
export const BADGE_ART_WIDTHS = [128, 256] as const;
/** Icons are shown at 24 to 40; 128 is enough. */
export const BADGE_ICON_WIDTHS = [64, 128] as const;

export interface BadgeArtEntry {
  readonly id: BadgeArtId;
  readonly tier: BadgeTier;
  /** Intrinsic dimensions of the largest variant. */
  readonly width: number;
  readonly height: number;
  /** Width-described srcsets, AVIF first with WebP as the fallback format. */
  readonly avifSrcset: string;
  readonly webpSrcset: string;
  /** Fallback src: the largest WebP variant. */
  readonly src: string;
}

export interface BadgeIconArtEntry {
  readonly id: BadgeArtId;
  readonly width: number;
  readonly height: number;
  readonly avifSrcset: string;
  readonly webpSrcset: string;
  readonly src: string;
}

function badgeFile(id: BadgeArtId, tier: BadgeTier, width: number, format: "avif" | "webp") {
  const url = BADGE_FILES[`../../assets/badges/${id}-${tier}-${width}w.${format}`];
  if (!url) throw new Error(`Missing badge art: ${id}-${tier}-${width}w.${format}`);
  return url;
}

function iconFile(id: BadgeArtId, width: number, format: "avif" | "webp") {
  const url = ICON_FILES[`../../assets/badges/icons/${id}-${width}w.${format}`];
  if (!url) throw new Error(`Missing badge icon: ${id}-${width}w.${format}`);
  return url;
}

function srcset(
  find: (width: number, format: "avif" | "webp") => string,
  widths: readonly number[],
  format: "avif" | "webp",
) {
  return widths.map((width) => `${find(width, format)} ${width}w`).join(", ");
}

function badgeEntry(id: BadgeArtId, tier: BadgeTier): BadgeArtEntry {
  const find = (width: number, format: "avif" | "webp") => badgeFile(id, tier, width, format);
  return {
    id,
    tier,
    width: 256,
    height: 256,
    avifSrcset: srcset(find, BADGE_ART_WIDTHS, "avif"),
    webpSrcset: srcset(find, BADGE_ART_WIDTHS, "webp"),
    src: badgeFile(id, tier, 256, "webp"),
  };
}

function iconEntry(id: BadgeArtId): BadgeIconArtEntry {
  const find = (width: number, format: "avif" | "webp") => iconFile(id, width, format);
  return {
    id,
    width: 128,
    height: 128,
    avifSrcset: srcset(find, BADGE_ICON_WIDTHS, "avif"),
    webpSrcset: srcset(find, BADGE_ICON_WIDTHS, "webp"),
    src: iconFile(id, 128, "webp"),
  };
}

/** The tiers one award has art for: its one-off badge, or all four. */
export function badgeTiersFor(id: BadgeArtId): readonly BadgeTier[] {
  return ONE_OFF_BADGES.has(id) ? ["one-off"] : ["bronze", "silver", "gold", "diamond"];
}

/** Every composed badge by `${id}-${tier}`. */
export const BADGE_ART = Object.fromEntries(
  BADGE_ART_IDS.flatMap((id) =>
    badgeTiersFor(id).map((tier) => [`${id}-${tier}`, badgeEntry(id, tier)]),
  ),
) as Record<`${BadgeArtId}-${BadgeTier}`, BadgeArtEntry>;

/** One composed badge. A tier the award does not have throws. */
export function badgeArt(id: string, tier: BadgeTier): BadgeArtEntry {
  const found = BADGE_ART[`${id}-${tier}` as `${BadgeArtId}-${BadgeTier}`];
  if (!found) throw new Error(`No badge art for ${id} at ${tier}.`);
  return found;
}

/** The 28 centre icons, for list rows. */
export const BADGE_ICONS = Object.fromEntries(
  BADGE_ART_IDS.map((id) => [id, iconEntry(id)]),
) as Record<BadgeArtId, BadgeIconArtEntry>;

/** One award's centre icon. */
export function badgeIcon(id: string): BadgeIconArtEntry {
  const found = BADGE_ICONS[id as BadgeArtId];
  if (!found) throw new Error(`No badge icon for ${id}.`);
  return found;
}
