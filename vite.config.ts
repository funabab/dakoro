import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { parseEnv } from "./src/config/env.ts";

export default defineConfig(({ mode }) => {
  // Fail the dev server and the build on any missing or invalid setting (TECH-STACK 9).
  const env = parseEnv(loadEnv(mode, process.cwd(), "VITE_"));
  // TECH-STACK 4: the CC BY avatar styles must not ship until the credits page
  // exists. Their data and faces live in one module; a production build
  // without the flag gets an empty one, so Vite never emits their files.
  const shipCreditStyles = mode !== "production" || env.VITE_BUDDY_CC_BY_STYLES;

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
        spa: { enabled: true, maskPath: "/app" },
        pages: [{ path: "/" }, { path: "/privacy" }, { path: "/terms" }],
        prerender: { autoStaticPathsDiscovery: false, crawlLinks: false },
      }),
      viteReact(),
      tailwindcss(),
    ],
  };
});
