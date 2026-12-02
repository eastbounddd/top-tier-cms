"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { themeStorageKey } from "@/lib/theme";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const isDark = () => document.documentElement.dataset.theme === "dark";
const serverIsDark = () => false;
let transitionTimeout: number | undefined;

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, serverIsDark);

  function toggleTheme() {
    const root = document.documentElement;
    const nextTheme = isDark() ? "light" : "dark";
    root.setAttribute("data-theme-transition", "");
    root.dataset.themePreference = "explicit";
    root.dataset.theme = nextTheme;
    try { localStorage.setItem(themeStorageKey, nextTheme); } catch {}
    window.clearTimeout(transitionTimeout);
    transitionTimeout = window.setTimeout(() => root.removeAttribute("data-theme-transition"), 220);
  }

  return <button
    type="button"
    className="theme-toggle"
    aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    onClick={toggleTheme}
  >
    <Moon className="theme-toggle-moon" size={18} aria-hidden="true" />
    <Sun className="theme-toggle-sun" size={18} aria-hidden="true" />
  </button>;
}
