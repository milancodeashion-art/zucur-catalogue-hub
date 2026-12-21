import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getDB } from "@/server/cf";
import {
  deleteAdminBanner,
  listAdminBanners,
  saveAdminBanner,
  toggleAdminBanner,
} from "@/server/db";

export const Route = createFileRoute("/api/admin/banners")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const page = Number(url.searchParams.get("page") ?? "1") || 1;
          const pageSize = Number(url.searchParams.get("pageSize") ?? "10") || 10;

          const db = await getDB();
          return jsonResponse(await listAdminBanners(db, page, pageSize));
        } catch (error) {
          return handleApiError(error);
        }
      },
      POST: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as Parameters<typeof saveAdminBanner>[1];
          const db = await getDB();
          const id = await saveAdminBanner(db, { ...body, id: undefined });
          return jsonResponse({ id }, 201);
        } catch (error) {
          return handleApiError(error);
        }
      },
      PUT: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as Parameters<typeof saveAdminBanner>[1];
          if (!body?.id) return jsonResponse({ error: "Banner ID is required." }, 400);
          const db = await getDB();
          const id = await saveAdminBanner(db, body);
          return jsonResponse({ id });
        } catch (error) {
          return handleApiError(error);
        }
      },
      PATCH: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as { id?: string; active?: boolean };
          if (!body?.id || typeof body.active !== "boolean") {
            return jsonResponse({ error: "Banner ID and active flag are required." }, 400);
          }
          const db = await getDB();
          await toggleAdminBanner(db, body.id, body.active);
          return jsonResponse({ ok: true });
        } catch (error) {
          return handleApiError(error);
        }
      },
      DELETE: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const id = url.searchParams.get("id");
          if (!id) return jsonResponse({ error: "Banner ID is required." }, 400);
          const db = await getDB();
          await deleteAdminBanner(db, id);
          return jsonResponse({ ok: true });
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
