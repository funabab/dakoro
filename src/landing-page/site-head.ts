/**
 * Shared `<head>` for the prerendered landing pages.
 *
 * Everything here renders into the static HTML at build time (route
 * `head()`), so social crawlers see it without running JS. Note: TanStack
 * dedupes meta tags by their `name`, so only one `theme-color` survives —
 * it uses the light paper colour.
 */

export const SITE_URL = "https://trydakoro.web.app";
export const OG_IMAGE_URL = `${SITE_URL}/og-image-1200x630.jpg`;

const ICON_LINKS = [
  { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
] as const;

export interface PageHead {
  readonly title: string;
  readonly description: string;
  /** Slashless canonical path: "" for /, "/privacy", "/terms. */
  readonly path: string;
}

export function pageHead({ title, description, path }: PageHead) {
  const url = `${SITE_URL}${path}`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:image", content: OG_IMAGE_URL },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: OG_IMAGE_URL },
      { name: "theme-color", content: "#faf0e6" },
    ],
    links: [{ rel: "canonical", href: url }, ...ICON_LINKS],
  };
}
