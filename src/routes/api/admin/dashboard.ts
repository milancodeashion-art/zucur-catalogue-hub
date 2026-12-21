import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getDB } from "@/server/cf";
import { getAdminDashboardData } from "@/server/db";

export const Route = createFileRoute("/api/admin/dashboard")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const db = await getDB();
          return jsonResponse(await getAdminDashboardData(db));
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
