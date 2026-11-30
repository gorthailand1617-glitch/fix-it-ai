"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { loadThemePreference, saveThemePreference } from "@/lib/storage";
import { applyThemeToDocument } from "@/lib/theme";
import { ThemePreference } from "@/types/repair";

const subscribeSystemDark = (callback: () => void) => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
};

const getSystemDark = () => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
};

export function useTheme() {
  const [themePreference, setThemeState] = useState<ThemePreference>("system");
  const systemDark = useSyncExternalStore(
    subscribeSystemDark,
    getSystemDark,
    () => false
  );

  const isDark =
    themePreference === "dark" ||
    (themePreference === "system" && systemDark);

  useEffect(() => {
    let cancelled = false;
    loadThemePreference().then((loaded) => {
      if (cancelled) return;
      setThemeState(loaded);
      applyThemeToDocument(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    applyThemeToDocument(themePreference);
  }, [themePreference, systemDark]);

  const setThemePreference = useCallback((next: ThemePreference) => {
    setThemeState(next);
    applyThemeToDocument(next);
    void saveThemePreference(next);
  }, []);

  const toggleDarkLight = useCallback(() => {
    setThemePreference(isDark ? "light" : "dark");
  }, [isDark, setThemePreference]);

  return {
    themePreference,
    isDark,
    setThemePreference,
    toggleDarkLight,
  };
}
