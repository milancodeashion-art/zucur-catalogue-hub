import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getDB } from "@/server/cf";
import { listAdminVisitors } from "@/server/db";

export const Route = createFileRoute("/api/admin/visitors")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const page = Number(url.searchParams.get("page") ?? "1") || 1;
          const pageSize = Number(url.searchParams.get("pageSize") ?? "15") || 15;

          const db = await getDB();
          return jsonResponse(await listAdminVisitors(db, page, pageSize));
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
