import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

/**
 * Component tests that need a real browser (TECH-STACK 11): the layout rules
 * the owner set (an info tip centred on its label within a pixel, tips above
 * the overlay they open from, no line ending on one word, nothing jumping
 * between states, no sideways scroll). jsdom has no layout, so they can't be
 * unit tests; they are not user journeys either, so they are not blocking
 * end-to-end specs. Each renders one real component with the app's real
 * stylesheets in Chrome and measures it.
 *
 * Run with `pnpm test:browser`. The files are `*.browser.test.tsx`, next to
 * the component they measure; the jsdom run (`pnpm test`) leaves them out.
 */
export default defineConfig({
  plugins: [viteReact(), tailwindcss()],
  // Bundle the app's dependencies before the first test instead of as each
  // is met: a dependency found mid-run reloads the page and can leave two
  // copies of React behind.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "vitest-browser-react",
      "@heroui/react",
      "@hugeicons/react",
      "@hugeicons/core-free-icons",
      "motion/react",
      "react-aria",
      "react-aria-components",
      "@react-aria/utils",
      "@internationalized/date",
      "@dicebear/core",
      "@date-fns/tz",
      "@tanstack/react-router",
      "rrule",
      "zod",
    ],
  },
  resolve: {
    dedupe: ["react", "react-dom"],
    tsconfigPaths: true,
    // The layout tests sit outside tsconfig.json's files (they have their own
    // project, tsconfig.browser.json), so its paths are spelled out here.
    alias: {
      "#test": new URL("./tests/support", import.meta.url).pathname,
      "~": new URL("./src", import.meta.url).pathname,
      "#buddy-credit-styles": new URL("./src/shared/buddy/credit-styles.ts", import.meta.url)
        .pathname,
    },
  },
  test: {
    include: ["src/**/*.browser.test.{ts,tsx}"],
    // The app parses every VITE_* value at import; the same public test
    // values as the unit run.
    env: {
      VITE_FIREBASE_API_KEY: "test-api-key",
      VITE_FIREBASE_AUTH_DOMAIN: "demo-dakoro.firebaseapp.com",
      VITE_FIREBASE_PROJECT_ID: "demo-dakoro",
      VITE_FIREBASE_STORAGE_BUCKET: "demo-dakoro.firebasestorage.app",
      VITE_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
      VITE_FIREBASE_APP_ID: "1:000000000000:web:0000000000000000000000",
      VITE_RECAPTCHA_SITE_KEY: "test-site-key",
    },
    browser: {
      enabled: true,
      headless: true,
      // The Chrome already on the machine and on the CI runner, as the
      // end-to-end run uses: no browser download.
      provider: playwright({ launchOptions: { channel: "chrome" } }),
      instances: [{ browser: "chromium" }],
      viewport: { width: 1440, height: 900 },
      screenshotFailures: false,
    },
  },
});
