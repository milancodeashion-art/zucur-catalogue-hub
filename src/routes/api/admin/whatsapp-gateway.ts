import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getCfEnv, getDB } from "@/server/cf";
import {
  callGateway,
  getGatewayConfig,
  saveGatewayConfig,
  type GatewayStatusResponse,
} from "@/server/whatsapp-gateway";

export const Route = createFileRoute("/api/admin/whatsapp-gateway")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const env = await getCfEnv();
          const db = await getDB();
          const cfg = await getGatewayConfig(db, env);

          if (!cfg.url || !cfg.secret) {
            const unconfigured: GatewayStatusResponse = {
              ok: false,
              status: "unconfigured",
              lastError: "Save your Render Gateway URL and Gateway Secret to connect WhatsApp.",
            };
            return jsonResponse({
              config: { url: cfg.url, hasSecret: Boolean(cfg.secret) },
              gateway: unconfigured,
            });
          }

          try {
            const res = await callGateway(cfg, "/status", { method: "GET" });
            const payload = (await res.json().catch(() => null)) as GatewayStatusResponse | null;
            if (!res.ok || !payload) {
              return jsonResponse({
                config: { url: cfg.url, hasSecret: true },
                gateway: {
                  ok: false,
                  status: "unreachable",
                  lastError:
                    (payload as { error?: string } | null)?.error ||
                    `Gateway returned HTTP ${res.status}`,
                } satisfies GatewayStatusResponse,
              });
            }
            return jsonResponse({
              config: { url: cfg.url, hasSecret: true },
              gateway: payload,
            });
          } catch (err) {
            return jsonResponse({
              config: { url: cfg.url, hasSecret: true },
              gateway: {
                ok: false,
                status: "unreachable",
                lastError:
                  err instanceof Error ? err.message : "Could not reach WhatsApp gateway.",
              } satisfies GatewayStatusResponse,
            });
          }
        } catch (error) {
          return handleApiError(error);
        }
      },
      PUT: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json().catch(() => null)) as {
            url?: string;
            secret?: string;
          } | null;
          const url = body?.url?.trim() ?? "";
          if (url && !/^https?:\/\/.+/.test(url)) {
            return jsonResponse(
              { error: "Enter a valid http:// or https:// Gateway URL." },
              400,
            );
          }

          const db = await getDB();
          await saveGatewayConfig(db, {
            url,
            ...(body?.secret?.trim() ? { secret: body.secret.trim() } : {}),
          });
          return jsonResponse({ ok: true });
        } catch (error) {
          return handleApiError(error);
        }
      },
      POST: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json().catch(() => null)) as {
            action?: "test" | "logout";
            phone?: string;
            text?: string;
          } | null;

          const env = await getCfEnv();
          const db = await getDB();
          const cfg = await getGatewayConfig(db, env);
          if (!cfg.url || !cfg.secret) {
            return jsonResponse({ error: "Gateway URL and Secret must be saved first." }, 400);
          }

          if (body?.action === "logout") {
            const res = await callGateway(cfg, "/logout", { method: "POST" });
            const data = (await res.json().catch(() => ({}))) as { error?: string };
            if (!res.ok) {
              return jsonResponse({ error: data.error || "Failed to disconnect WhatsApp" }, res.status);
            }
            return jsonResponse({ ok: true });
          }

          if (body?.action === "test") {
            const phone = body.phone?.trim() ?? "";
            const text = body.text?.trim() ?? "";
            if (!phone || !text) {
              return jsonResponse({ error: "Phone number and message are required." }, 400);
            }
            const res = await callGateway(cfg, "/send", {
              method: "POST",
              body: JSON.stringify({ phone, text }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              messageId?: string;
              error?: string;
            };
            if (!res.ok) {
              return jsonResponse(
                { error: data.error || `Gateway error (${res.status})` },
                res.status,
              );
            }
            return jsonResponse({ ok: true, messageId: data.messageId ?? null });
          }

          return jsonResponse({ error: "Unsupported action" }, 400);
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
