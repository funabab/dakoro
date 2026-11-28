// Runs synchronously from the document head before React can mount useTheme.
(() => {
  let theme;
  try {
    theme = localStorage.getItem("heroui-theme");
    if (theme !== null && theme !== "light" && theme !== "dark" && theme !== "system") {
      // HeroUI accepts custom theme names. Dakoro supports only these three.
      localStorage.removeItem("heroui-theme");
    }
  } catch {
    // Follow the system when storage is unavailable.
  }

  const resolved =
    theme === "light" || theme === "dark"
      ? theme
      : window.matchMedia?.("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  const root = document.documentElement;
  root.classList.remove(resolved === "dark" ? "light" : "dark");
  root.classList.add(resolved);
  root.setAttribute("data-theme", resolved);
})();
