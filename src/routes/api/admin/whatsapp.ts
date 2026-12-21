import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getDB } from "@/server/cf";
import { listAdminWhatsappEnquiries } from "@/server/db";

export const Route = createFileRoute("/api/admin/whatsapp")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const fromIso = url.searchParams.get("fromIso") ?? new Date(0).toISOString();
          const toIso = url.searchParams.get("toIso") ?? new Date().toISOString();
          const sort = url.searchParams.get("sort") === "oldest" ? "oldest" : "newest";
          const page = Number(url.searchParams.get("page") ?? "1") || 1;
          const pageSize = Number(url.searchParams.get("pageSize") ?? "15") || 15;

          const db = await getDB();
          return jsonResponse(
            await listAdminWhatsappEnquiries(db, { fromIso, toIso, sort, page, pageSize }),
          );
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
