import "@testing-library/jest-dom/vitest";

// jsdom has no matchMedia. Components ask it for the reduced-motion
// preference (and the app's motion library does too); answer "no
// preference" so the accessible, animated paths render. A test that needs
// reduced motion can replace window.matchMedia itself.
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}
