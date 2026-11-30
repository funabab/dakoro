// Runs synchronously from the document head before React can mount ThemeProvider.
(() => {
  // The landing nav's removed toggle wrote this key. Clear it so a returning
  // visitor follows the system instead of a choice they can no longer change.
  const LEGACY_KEY = "heroui-theme";
  const STORAGE_KEY = "dakoro-theme";
  let choice = "system";
  try {
    localStorage.removeItem(LEGACY_KEY);
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      choice = stored;
    } else if (stored !== null) {
      // Dakoro supports only these three values.
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Follow the system when storage is unavailable.
  }

  const resolved =
    choice === "light" || choice === "dark"
      ? choice
      : window.matchMedia?.("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  const root = document.documentElement;
  // The account's "Reduce motion: Always", remembered on this device so the
  // first paint is already calm.
  try {
    if (localStorage.getItem("dakoro-motion") === "always") {
      root.setAttribute("data-motion", "reduce");
    }
  } catch {
    // Follow the system when storage is unavailable.
  }
  root.classList.remove(resolved === "dark" ? "light" : "dark");
  root.classList.add(resolved);
  root.setAttribute("data-theme", resolved);
})();
