import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [viteReact()],
  // Tests are a development-like build: the e2e fake paths stay available
  // (vite.config.ts replaces this constant in the app builds).
  define: { __E2E_FAKES__: "true" },
  // Tests are a development-like build, so they see every avatar style.
  resolve: {
    tsconfigPaths: true,
    alias: {
      "#buddy-credit-styles": new URL("./src/app/buddy/credit-styles.ts", import.meta.url).pathname,
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
    setupFiles: ["./tests/setup.ts"],
    // Unit tests run without .env.local (CI has no env file). The app parses
    // every VITE_* value at import, so give it a valid test configuration:
    // these are public identifiers, not secrets, and never leave this process.
    env: {
      VITE_FIREBASE_API_KEY: "test-api-key",
      VITE_FIREBASE_AUTH_DOMAIN: "demo-dakoro.firebaseapp.com",
      VITE_FIREBASE_PROJECT_ID: "demo-dakoro",
      VITE_FIREBASE_STORAGE_BUCKET: "demo-dakoro.firebasestorage.app",
      VITE_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
      VITE_FIREBASE_APP_ID: "1:000000000000:web:0000000000000000000000",
      VITE_RECAPTCHA_SITE_KEY: "test-site-key",
    },
  },
});
