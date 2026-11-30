import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  dismissPwaInstall,
  getPwaServerSnapshot,
  getPwaSessionStartedAt,
  getPwaSnapshot,
  PWA_PROMPT_DELAY_MS,
  subscribePwa,
  triggerPwaInstall,
} from "@/lib/pwa";
import { useVisitor } from "@/lib/visitor";

export function PwaInstallPrompt() {
  const { visitor, ready } = useVisitor();
  const { canInstall, installed, dismissed, ios } = useSyncExternalStore(
    subscribePwa,
    getPwaSnapshot,
    getPwaServerSnapshot,
  );
  const [delayElapsed, setDelayElapsed] = useState(false);
  const [installing, setInstalling] = useState(false);

  const eligible = !ios && !installed && !dismissed;

  useEffect(() => {
    if (!eligible || delayElapsed) return;

    const elapsed = Date.now() - getPwaSessionStartedAt();
    const remaining = Math.max(0, PWA_PROMPT_DELAY_MS - elapsed);

    const timer = window.setTimeout(() => {
      setDelayElapsed(true);
    }, remaining);

    return () => window.clearTimeout(timer);
  }, [eligible, delayElapsed]);

  const visible = eligible && delayElapsed && canInstall && ready && Boolean(visitor);

  if (!visible) return null;

  async function handleInstall() {
    setInstalling(true);
    try {
      await triggerPwaInstall();
    } finally {
      setInstalling(false);
    }
  }

  return (
    <aside
      role="dialog"
      aria-label="Install Zucur Mart app"
      className="fixed bottom-4 left-4 right-[4.5rem] z-50 animate-in fade-in slide-in-from-bottom-4 duration-300 sm:bottom-6 sm:left-6 sm:right-auto sm:w-[360px]"
    >
      <div className="relative overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-start gap-3 p-4">
          <img
            src="/pwa-192x192.png"
            alt="Zucur Mart"
            className="size-12 shrink-0 rounded-lg border border-border bg-white object-contain p-0.5"
          />
          <div className="min-w-0 flex-1 pr-5">
            <p className="font-display text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">
              Install Web App
            </p>
            <h2 className="mt-0.5 font-display text-sm font-bold text-navy">
              Add Zucur Mart to your device
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Open the B2B wholesale catalogue directly from your home screen or desktop.
            </p>
          </div>
          <button
            type="button"
            onClick={dismissPwaInstall}
            aria-label="Close install prompt"
            className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/40 px-4 py-2.5">
          <Button type="button" variant="ghost" size="sm" onClick={dismissPwaInstall}>
            Not now
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleInstall}
            disabled={installing}
            className="gap-1.5"
          >
            <Download className="size-3.5" />
            {installing ? "Installing…" : "Install App"}
          </Button>
        </div>
      </div>
    </aside>
  );
}
