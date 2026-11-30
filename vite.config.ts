import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { SHIP_CC_BY_AVATAR_STYLES } from "./src/config/credit-styles.ts";
import { parseEnv } from "./src/config/env.ts";
import { prerenderedPages, spaMaskPath, spaShellPath } from "./src/config/prerender.ts";

export default defineConfig(({ mode }) => {
  // Fail the dev server and the build on any missing or invalid setting (TECH-STACK 9).
  parseEnv(loadEnv(mode, process.cwd(), "VITE_"));
  // The CC BY avatar styles ship only while the credits page names their
  // artists (src/config/credit-styles.ts, the one decision point). With it
  // off, their data and faces live in a module that is swapped for an empty
  // one, so Vite never emits their files.
  const shipCreditStyles = SHIP_CC_BY_AVATAR_STYLES;

  return {
    resolve: {
      tsconfigPaths: true,
      alias: {
        "#buddy-credit-styles": fileURLToPath(
          new URL(
            shipCreditStyles
              ? "./src/app/buddy/credit-styles.ts"
              : "./src/app/buddy/credit-styles.empty.ts",
            import.meta.url,
          ),
        ),
      },
    },
    plugins: [
      // SPA mode with prerendered landing pages (TECH-STACK 3). The shell
      // mask must NOT be a content path: the shell entry wins the prerender
      // path map and would swallow that page's content (research 6, trap 1).
      tanstackStart({
        spa: { enabled: true, maskPath: spaMaskPath, prerender: { outputPath: spaShellPath } },
        pages: prerenderedPages.map((path) => ({ path })),
        // No retryCount: the plugin's retry path re-queues a path it has
        // already seen, so it never retries and still exits 0 without the
        // page. Let a failed prerender fail the build; if it flakes in CI,
        // retry the whole build step there. scripts/check-dist-prerender.mjs
        // also refuses to let a partial build through.
        prerender: {
          autoStaticPathsDiscovery: false,
          crawlLinks: false,
        },
      }),
      viteReact(),
      tailwindcss(),
    ],
  };
});
