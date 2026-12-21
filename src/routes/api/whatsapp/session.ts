import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse } from "@/server/auth";
import { getCfEnv, getDB, getKV } from "@/server/cf";
import { verifyGatewaySecret, WHATSAPP_SESSION_KV_KEY } from "@/server/whatsapp-gateway";

async function authorizeGateway(request: Request): Promise<Response | null> {
  const env = await getCfEnv();
  const db = await getDB();
  const ok = await verifyGatewaySecret(request, db, env);
  if (!ok) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }
  return null;
}

export const Route = createFileRoute("/api/whatsapp/session")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const denied = await authorizeGateway(request);
          if (denied) return denied;

          const kv = await getKV();
          const raw = await kv.get(WHATSAPP_SESSION_KV_KEY, "text");
          if (!raw) return jsonResponse({ ok: true, files: {} });

          const parsed = JSON.parse(raw) as { files?: Record<string, string> };
          return jsonResponse({ ok: true, files: parsed?.files ?? {} });
        } catch (error) {
          return handleApiError(error);
        }
      },
      POST: async ({ request }) => {
        try {
          const denied = await authorizeGateway(request);
          if (denied) return denied;

          const body = (await request.json().catch(() => null)) as {
            files?: Record<string, unknown>;
          } | null;
          if (!body?.files || typeof body.files !== "object") {
            return jsonResponse({ ok: false, error: "Invalid session payload" }, 400);
          }

          const files: Record<string, string> = {};
          for (const [name, content] of Object.entries(body.files)) {
            if (!name || name.includes("..") || /[/\\]/.test(name)) continue;
            if (typeof content !== "string") continue;
            files[name] = content;
          }

          const kv = await getKV();
          await kv.put(
            WHATSAPP_SESSION_KV_KEY,
            JSON.stringify({ files, updatedAt: new Date().toISOString() }),
          );
          return jsonResponse({ ok: true, count: Object.keys(files).length });
        } catch (error) {
          return handleApiError(error);
        }
      },
      DELETE: async ({ request }) => {
        try {
          const denied = await authorizeGateway(request);
          if (denied) return denied;

          const kv = await getKV();
          await kv.delete(WHATSAPP_SESSION_KV_KEY);
          return jsonResponse({ ok: true });
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
