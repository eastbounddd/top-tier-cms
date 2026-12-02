export const themeStorageKey = "top-tier-theme";
export const darkThemeQuery = "(prefers-color-scheme: dark)";

export const initializeTheme = `(() => {
  const root = document.documentElement;
  const system = window.matchMedia(${JSON.stringify(darkThemeQuery)});
  let saved;
  try { saved = localStorage.getItem(${JSON.stringify(themeStorageKey)}); } catch {}
  if (saved === "light" || saved === "dark") {
    root.dataset.theme = saved;
    root.dataset.themePreference = "explicit";
  } else {
    root.dataset.theme = system.matches ? "dark" : "light";
  }
  system.addEventListener("change", event => {
    if (root.dataset.themePreference !== "explicit") {
      root.dataset.theme = event.matches ? "dark" : "light";
    }
  });
})();`;
