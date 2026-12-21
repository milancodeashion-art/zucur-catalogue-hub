import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getCfEnv, getDB } from "@/server/cf";
import { deleteAdminProduct, listAdminProducts, saveAdminProduct } from "@/server/db";
import {
  cancelQueuedStockAlerts,
  processStockAlertBatch,
  queueBackInStockAlerts,
  STOCK_ALERT_IMMEDIATE_BATCH,
} from "@/server/whatsapp-gateway";

export const Route = createFileRoute("/api/admin/products")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const search = url.searchParams.get("search") ?? "";
          const stockParam = url.searchParams.get("stock");
          const stock =
            stockParam === "available" || stockParam === "stock_out" ? stockParam : "all";
          const page = Number(url.searchParams.get("page") ?? "1") || 1;
          const pageSize = Number(url.searchParams.get("pageSize") ?? "12") || 12;

          const db = await getDB();
          return jsonResponse(await listAdminProducts(db, { search, stock, page, pageSize }));
        } catch (error) {
          return handleApiError(error);
        }
      },
      POST: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as Parameters<typeof saveAdminProduct>[1];
          const db = await getDB();
          const id = await saveAdminProduct(db, { ...body, id: undefined });
          return jsonResponse({ id }, 201);
        } catch (error) {
          return handleApiError(error);
        }
      },
      PUT: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as Parameters<typeof saveAdminProduct>[1];
          if (!body?.id) return jsonResponse({ error: "Product ID is required." }, 400);

          const env = await getCfEnv();
          const db = await getDB();
          const prev = await db
            .prepare(`SELECT stock_status FROM products WHERE id = ? LIMIT 1`)
            .bind(body.id)
            .first<{ stock_status: string }>();

          const id = await saveAdminProduct(db, body);

          let notifiedCount = 0;
          let queuedRemaining = 0;

          if (prev?.stock_status === "stock_out" && body.stock_status === "available") {
            const queued = await queueBackInStockAlerts(db, id);
            if (queued > 0) {
              const batch = await processStockAlertBatch({
                db,
                env,
                siteOrigin: new URL(request.url).origin,
                limit: STOCK_ALERT_IMMEDIATE_BATCH,
                productId: id,
              });
              notifiedCount = batch.sent;
              queuedRemaining = batch.remaining;
            }
          } else if (prev?.stock_status === "available" && body.stock_status === "stock_out") {
            await cancelQueuedStockAlerts(db, id);
          }

          return jsonResponse({ id, notifiedCount, queuedRemaining });
        } catch (error) {
          return handleApiError(error);
        }
      },
      DELETE: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const id = url.searchParams.get("id");
          if (!id) return jsonResponse({ error: "Product ID is required." }, 400);
          const db = await getDB();
          await deleteAdminProduct(db, id);
          return jsonResponse({ ok: true });
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
