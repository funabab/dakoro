import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { parseEnv } from "./src/config/env.ts";

export default defineConfig(({ mode }) => {
  // Fail the dev server and the build on any missing or invalid setting (TECH-STACK 9).
  parseEnv(loadEnv(mode, process.cwd(), "VITE_"));

  return {
    resolve: { tsconfigPaths: true },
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
