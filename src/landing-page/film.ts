/**
 * The placeholder promo film shown in the landing-page film dialog.
 *
 * Spring (2019) by Blender Studio, released under CC BY 4.0. Keep the video
 * id in this one constant so the real hackathon film is a one-line swap.
 * If Spring's licence doesn't check out, use Big Buck Bunny (`aqz-KE-bpKQ`,
 * Blender, CC BY 3.0) instead.
 */
export const FILM_VIDEO_ID = "WhWc3b3KhnY";

export const FILM_TITLE = "Meet Dakoro";

export const FILM_CREDIT_NAME = "Spring";
export const FILM_CREDIT_STUDIO = "Blender Studio";
export const FILM_CREDIT_LICENCE = "CC BY 4.0";
export const FILM_CREDIT_LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";
export const FILM_WATCH_URL = `https://www.youtube.com/watch?v=${FILM_VIDEO_ID}`;

/** Privacy-enhanced embed. Mount the iframe only after the visitor clicks play. */
export function filmEmbedUrl(videoId: string = FILM_VIDEO_ID): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1`;
}
