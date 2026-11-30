"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  BeforeInstallPromptEvent,
  isStandaloneDisplayMode,
  registerServiceWorker,
} from "@/lib/pwa";

const subscribeOnline = (callback: () => void) => {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
};

const emptySubscribe = () => () => {};

export function usePwaStatus() {
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    () => (typeof navigator !== "undefined" ? navigator.onLine : true),
    () => true
  );
  const standaloneInstalled = useSyncExternalStore(
    emptySubscribe,
    isStandaloneDisplayMode,
    () => false
  );
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installedOverride, setInstalledOverride] = useState(false);

  const isInstalled = standaloneInstalled || installedOverride;

  useEffect(() => {
    void registerServiceWorker();

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setInstalledOverride(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<boolean> => {
    if (!installPrompt) return false;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstallPrompt(null);
        setInstalledOverride(true);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [installPrompt]);

  return {
    isOnline,
    canInstall: Boolean(installPrompt) && !isInstalled,
    isInstalled,
    triggerInstall,
  };
}
