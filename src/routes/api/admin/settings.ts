import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getDB } from "@/server/cf";
import { getPublicSiteSettings, saveAdminSiteSettings } from "@/server/db";

export const Route = createFileRoute("/api/admin/settings")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const db = await getDB();
          return jsonResponse({ settings: await getPublicSiteSettings(db) });
        } catch (error) {
          return handleApiError(error);
        }
      },
      PUT: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as Parameters<typeof saveAdminSiteSettings>[1];
          const db = await getDB();
          const id = await saveAdminSiteSettings(db, body);
          return jsonResponse({ id });
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
