import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { parseEnv } from "./src/config/env.ts";
import { prerenderedPages, spaMaskPath, spaShellPath } from "./src/config/prerender.ts";

export default defineConfig(({ mode }) => {
  // Fail the dev server and the build on any missing or invalid setting (TECH-STACK 9).
  const env = parseEnv(loadEnv(mode, process.cwd(), "VITE_"));
  // TECH-STACK 4: the CC BY avatar styles must not ship until the credits page
  // exists. Their data and faces live in one module; a production build
  // without the flag gets an empty one, so Vite never emits their files.
  const shipCreditStyles = mode !== "production" || env.VITE_BUDDY_CC_BY_STYLES;
  // The e2e fakes (?fakeChecks=, ?fakeSession=, ...) are a development and
  // test tool. A production build carries them only when an e2e run asks for
  // them explicitly, and then only with the second, CI-only opt-in: a deploy
  // that accidentally inherits VITE_E2E_FAKES fails here instead of shipping
  // strings that can switch the app into a fake. CI also scans the production
  // dist for fake markers (scripts/check-dist-fakes.mjs).
  if (mode === "production" && env.VITE_E2E_FAKES && process.env.E2E_ALLOW_FAKES !== "true") {
    throw new Error(
      "VITE_E2E_FAKES is set in a production build. Only the e2e job may set it, " +
        "together with E2E_ALLOW_FAKES=true; deploys must never enable the fakes.",
    );
  }
  const e2eFakes = mode !== "production" || env.VITE_E2E_FAKES;

  return {
    // One compile-time constant for every fake path, so a production build
    // tree-shakes all of them (src/env.d.ts declares it).
    define: { __E2E_FAKES__: JSON.stringify(e2eFakes) },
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
