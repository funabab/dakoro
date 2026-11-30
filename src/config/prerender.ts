/**
 * The routes the production build prerenders (TECH-STACK 3), the SPA shell's
 * mask path and its output file. `vite.config.ts` builds from these and
 * `scripts/check-dist-prerender.mjs` (CI lint and deploy) checks the output,
 * so a page cannot be added to one and forgotten in the other.
 */
export const prerenderedPages = ["/", "/privacy", "/terms", "/credits"] as const;
export const spaMaskPath = "/app";
export const spaShellPath = "/_shell";
