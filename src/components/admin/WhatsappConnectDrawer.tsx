import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Power, RefreshCw, Send, Smartphone, WifiOff } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";

interface GatewayStatus {
  ok: boolean;
  status: "connecting" | "qr" | "connected" | "disconnected" | "unconfigured" | "unreachable";
  connectedPhone?: string | null;
  connectedName?: string | null;
  qrDataUrl?: string | null;
  lastError?: string | null;
}

interface GatewayResponse {
  config: {
    url: string;
    hasSecret: boolean;
  };
  gateway: GatewayStatus;
}

export function WhatsappConnectDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [testPhone, setTestPhone] = useState("");
  const [testText, setTestText] = useState("Hello, This side from Zucur Mart");

  const statusQuery = useQuery({
    queryKey: ["admin-whatsapp-gateway"],
    queryFn: () => apiFetch<GatewayResponse>("/api/admin/whatsapp-gateway"),
    enabled: open,
    refetchInterval: (query) => {
      const s = query.state.data?.gateway?.status;
      return open && (s === "qr" || s === "connecting") ? 4000 : false;
    },
  });

  useEffect(() => {
    if (statusQuery.data?.config.url) {
      setUrl((prev) => prev || statusQuery.data!.config.url);
    }
  }, [statusQuery.data]);

  const saveConfig = useMutation({
    mutationFn: () =>
      apiFetch("/api/admin/whatsapp-gateway", {
        method: "PUT",
        body: JSON.stringify({
          url: url.trim(),
          ...(secret.trim() ? { secret: secret.trim() } : {}),
        }),
      }),
    onSuccess: () => {
      toast.success("Gateway settings saved");
      setSecret("");
      void queryClient.invalidateQueries({ queryKey: ["admin-whatsapp-gateway"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const sendTest = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; messageId?: string | null }>("/api/admin/whatsapp-gateway", {
        method: "POST",
        body: JSON.stringify({
          action: "test",
          phone: testPhone.trim(),
          text: testText.trim(),
        }),
      }),
    onSuccess: (res) => {
      toast.success(`Test message sent${res.messageId ? ` (${res.messageId})` : ""}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const disconnect = useMutation({
    mutationFn: () =>
      apiFetch("/api/admin/whatsapp-gateway", {
        method: "POST",
        body: JSON.stringify({ action: "logout" }),
      }),
    onSuccess: () => {
      toast.success("WhatsApp disconnected — generating fresh QR…");
      void queryClient.invalidateQueries({ queryKey: ["admin-whatsapp-gateway"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const gw = statusQuery.data?.gateway;
  const hasSecret = statusQuery.data?.config.hasSecret ?? false;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-navy">
            <Smartphone className="size-5 text-primary" />
            WhatsApp Connect
          </SheetTitle>
          <SheetDescription>
            Link your WhatsApp account via Baileys Gateway for free automated lead greetings.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          {/* Live Gateway Status */}
          <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Live Status
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void statusQuery.refetch()}
                disabled={statusQuery.isFetching}
              >
                <RefreshCw
                  className={`size-3.5 ${statusQuery.isFetching ? "animate-spin" : ""}`}
                />
                Refresh
              </Button>
            </div>

            {statusQuery.isLoading ? (
              <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Checking gateway status…
              </div>
            ) : gw?.status === "connected" ? (
              <div className="mt-3 space-y-3">
                <div className="flex items-center gap-2 rounded-md bg-success/10 px-3 py-2 text-sm font-semibold text-success">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>
                    Connected ({gw.connectedPhone ? `+${gw.connectedPhone}` : "Active"})
                  </span>
                </div>
                {gw.connectedName ? (
                  <p className="text-xs text-muted-foreground">
                    Account: <span className="font-medium text-navy">{gw.connectedName}</span>
                  </p>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={disconnect.isPending}
                  onClick={() => disconnect.mutate()}
                  className="w-full"
                >
                  {disconnect.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Power className="size-4" />
                  )}
                  Disconnect
                </Button>
              </div>
            ) : gw?.status === "qr" && gw.qrDataUrl ? (
              <div className="mt-3 flex flex-col items-center gap-3 text-center">
                <p className="text-xs text-muted-foreground">
                  Open WhatsApp → Linked Devices → Link a Device, and scan this QR (auto-refreshes
                  every 4s).
                </p>
                <img
                  src={gw.qrDataUrl}
                  alt="WhatsApp Link QR Code"
                  className="size-56 rounded-lg border border-border bg-white p-2"
                />
              </div>
            ) : gw?.status === "connecting" ? (
              <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" />
                Connecting to WhatsApp… (auto-checking every 4s)
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm font-medium text-muted-foreground">
                  <WifiOff className="size-4 shrink-0" />
                  <span>Disconnected</span>
                </div>
                {gw?.lastError ? (
                  <p className="text-xs text-destructive">{gw.lastError}</p>
                ) : null}
              </div>
            )}
          </div>

          {/* Gateway Settings */}
          <div className="space-y-3 rounded-lg border border-border bg-card p-4 shadow-sm">
            <h3 className="font-display text-sm font-bold text-navy">Gateway Settings</h3>
            <div className="space-y-1.5">
              <Label htmlFor="wa-gw-url">Gateway URL</Label>
              <Input
                id="wa-gw-url"
                name="wa_gateway_url_field"
                type="url"
                autoComplete="off"
                placeholder="https://zucur-whatsapp-gateway.onrender.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wa-gw-secret">
                Gateway Secret {hasSecret ? "(saved — leave blank to keep)" : ""}
              </Label>
              <Input
                id="wa-gw-secret"
                name="wa_gateway_secret_field"
                type="password"
                autoComplete="new-password"
                placeholder={hasSecret ? "••••••••••••" : "Enter GATEWAY_SECRET"}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
            </div>
            <Button
              type="button"
              size="sm"
              className="w-full"
              disabled={saveConfig.isPending || !url.trim()}
              onClick={() => saveConfig.mutate()}
            >
              {saveConfig.isPending ? "Saving…" : "Save Gateway Settings"}
            </Button>
          </div>

          {/* Send Test Message */}
          <div className="space-y-3 rounded-lg border border-border bg-card p-4 shadow-sm">
            <h3 className="font-display text-sm font-bold text-navy">Send Test Message</h3>
            <div className="space-y-1.5">
              <Label htmlFor="wa-test-phone">Recipient Phone</Label>
              <Input
                id="wa-test-phone"
                name="wa_test_phone_field"
                type="tel"
                autoComplete="off"
                placeholder="e.g. 9876543210 or +919876543210"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wa-test-text">Message</Label>
              <Textarea
                id="wa-test-text"
                rows={2}
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full"
              disabled={sendTest.isPending || gw?.status !== "connected"}
              onClick={() => sendTest.mutate()}
            >
              {sendTest.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
              Send Test Message
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
