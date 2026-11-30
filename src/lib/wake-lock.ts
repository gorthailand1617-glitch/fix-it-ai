interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

export function isWakeLockSupported(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as NavigatorWithWakeLock;
  return typeof nav.wakeLock?.request === "function";
}

export interface WakeLockController {
  acquire: () => Promise<boolean>;
  release: () => Promise<void>;
  isActive: () => boolean;
}

/**
 * Manages a Screen Wake Lock for Field Mode so the screen stays lit while repairing,
 * automatically re-acquiring when the user switches back to the tab.
 */
export function createWakeLockController(
  onStatusChange?: (active: boolean) => void
): WakeLockController {
  let sentinel: WakeLockSentinelLike | null = null;
  let desiredActive = false;

  const acquire = async (): Promise<boolean> => {
    desiredActive = true;
    if (!isWakeLockSupported()) {
      onStatusChange?.(false);
      return false;
    }

    if (sentinel && !sentinel.released) {
      onStatusChange?.(true);
      return true;
    }

    try {
      const nav = navigator as NavigatorWithWakeLock;
      const next = await nav.wakeLock!.request("screen");
      sentinel = next;
      next.addEventListener?.("release", () => {
        if (sentinel === next) {
          sentinel = null;
          onStatusChange?.(false);
        }
      });
      onStatusChange?.(true);
      return true;
    } catch {
      sentinel = null;
      onStatusChange?.(false);
      return false;
    }
  };

  const handleVisibilityChange = () => {
    if (
      desiredActive &&
      typeof document !== "undefined" &&
      document.visibilityState === "visible"
    ) {
      void acquire();
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  const release = async (): Promise<void> => {
    desiredActive = false;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    const current = sentinel;
    sentinel = null;
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // ignore release errors
      }
    }
    onStatusChange?.(false);
  };

  return {
    acquire,
    release,
    isActive: () => Boolean(sentinel && !sentinel.released),
  };
}
