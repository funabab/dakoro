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
      // SPA mode: static files plus a prerendered /_shell.html (TECH-STACK 3).
      tanstackStart({ spa: { enabled: true } }),
      viteReact(),
      tailwindcss(),
    ],
  };
});
