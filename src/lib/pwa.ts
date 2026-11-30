const INSTALLED_KEY = "zucur_pwa_installed";
const DISMISSED_AT_KEY = "zucur_pwa_dismissed_at";
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const PWA_PROMPT_DELAY_MS = 60 * 1000; // 1 minute

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

interface NavigatorWithPwa extends Navigator {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform?: string; url?: string }>>;
}

interface PwaSnapshot {
  canInstall: boolean;
  installed: boolean;
  dismissed: boolean;
  ios: boolean;
}

let initialized = false;
let sessionStartedAt = 0;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let sessionDismissed = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isAppleMobile = /iPad|iPhone|iPod/i.test(ua);
  const isIpadOs = /Macintosh/i.test(ua) && (window.navigator.maxTouchPoints ?? 0) > 1;
  return isAppleMobile || isIpadOs;
}

export function isRunningAsInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as NavigatorWithPwa;
  const displayModes = [
    "(display-mode: standalone)",
    "(display-mode: minimal-ui)",
    "(display-mode: window-controls-overlay)",
    "(display-mode: fullscreen)",
  ];
  const matchesDisplayMode = displayModes.some(
    (query) => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
  );
  const isIosStandalone = nav.standalone === true;
  const isAndroidTwa = document.referrer.startsWith("android-app://");
  return matchesDisplayMode || isIosStandalone || isAndroidTwa;
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

export function isPwaInstalled(): boolean {
  if (typeof window === "undefined") return false;
  return isRunningAsInstalledApp() || readStorage(INSTALLED_KEY) === "1";
}

export function isPwaDismissed(): boolean {
  if (typeof window === "undefined") return false;
  if (sessionDismissed) return true;
  const raw = readStorage(DISMISSED_AT_KEY);
  if (!raw) return false;
  const dismissedAt = Number(raw);
  if (!Number.isFinite(dismissedAt)) return false;
  return Date.now() - dismissedAt < DISMISS_COOLDOWN_MS;
}

function markInstalled(): void {
  writeStorage(INSTALLED_KEY, "1");
  deferredPrompt = null;
  notify();
}

export function getPwaSessionStartedAt(): number {
  if (!sessionStartedAt && typeof window !== "undefined") {
    sessionStartedAt = Date.now();
  }
  return sessionStartedAt;
}

export function initPwaSupport(): void {
  if (typeof window === "undefined" || initialized) return;
  initialized = true;
  sessionStartedAt = Date.now();

  if ("serviceWorker" in window.navigator) {
    window.navigator.serviceWorker.register("/sw.js").catch(() => {
      // Ignore SW registration failures on unsupported contexts.
    });
  }

  if (isRunningAsInstalledApp()) {
    markInstalled();
    return;
  }

  const nav = window.navigator as NavigatorWithPwa;
  if (typeof nav.getInstalledRelatedApps === "function") {
    nav
      .getInstalledRelatedApps()
      .then((apps) => {
        if (apps.length > 0) {
          markInstalled();
        }
      })
      .catch(() => {
        // Ignore if unsupported by browser/context.
      });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    // Never show custom auto-install prompt on iOS or when already installed.
    if (isIosDevice() || isPwaInstalled()) return;
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener("appinstalled", () => {
    markInstalled();
  });
}

const SERVER_SNAPSHOT: PwaSnapshot = {
  canInstall: false,
  installed: false,
  dismissed: false,
  ios: false,
};

let cachedSnapshot: PwaSnapshot = SERVER_SNAPSHOT;

export function getPwaServerSnapshot(): PwaSnapshot {
  return SERVER_SNAPSHOT;
}

export function getPwaSnapshot(): PwaSnapshot {
  const next: PwaSnapshot = {
    canInstall: deferredPrompt !== null,
    installed: isPwaInstalled(),
    dismissed: isPwaDismissed(),
    ios: isIosDevice(),
  };

  if (
    cachedSnapshot.canInstall === next.canInstall &&
    cachedSnapshot.installed === next.installed &&
    cachedSnapshot.dismissed === next.dismissed &&
    cachedSnapshot.ios === next.ios
  ) {
    return cachedSnapshot;
  }

  cachedSnapshot = next;
  return cachedSnapshot;
}

export function subscribePwa(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function triggerPwaInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const promptEvent = deferredPrompt;
  if (!promptEvent) return "unavailable";

  deferredPrompt = null;
  notify();

  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === "accepted") {
      markInstalled();
    } else {
      dismissPwaInstall();
    }
    return outcome;
  } catch {
    return "dismissed";
  }
}

export function dismissPwaInstall(): void {
  sessionDismissed = true;
  writeStorage(DISMISSED_AT_KEY, String(Date.now()));
  notify();
}
