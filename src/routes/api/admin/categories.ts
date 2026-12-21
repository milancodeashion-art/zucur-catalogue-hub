import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getDB } from "@/server/cf";
import { deleteAdminCategory, listAdminCategories, saveAdminCategory } from "@/server/db";

export const Route = createFileRoute("/api/admin/categories")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const all = url.searchParams.get("all") === "1";
          const page = Number(url.searchParams.get("page") ?? "1") || 1;
          const pageSize = Number(url.searchParams.get("pageSize") ?? "10") || 10;

          const db = await getDB();
          return jsonResponse(await listAdminCategories(db, { all, page, pageSize }));
        } catch (error) {
          return handleApiError(error);
        }
      },
      POST: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as Parameters<typeof saveAdminCategory>[1];
          const db = await getDB();
          const id = await saveAdminCategory(db, { ...body, id: undefined });
          return jsonResponse({ id }, 201);
        } catch (error) {
          return handleApiError(error);
        }
      },
      PUT: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as Parameters<typeof saveAdminCategory>[1];
          if (!body?.id) return jsonResponse({ error: "Category ID is required." }, 400);
          const db = await getDB();
          const id = await saveAdminCategory(db, body);
          return jsonResponse({ id });
        } catch (error) {
          return handleApiError(error);
        }
      },
      DELETE: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const id = url.searchParams.get("id");
          if (!id) return jsonResponse({ error: "Category ID is required." }, 400);
          const db = await getDB();
          await deleteAdminCategory(db, id);
          return jsonResponse({ ok: true });
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
