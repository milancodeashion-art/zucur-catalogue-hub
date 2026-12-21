import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getDB } from "@/server/cf";
import { listAdminInquiries, updateAdminInquiry } from "@/server/db";

export const Route = createFileRoute("/api/admin/inquiries")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          await requireAdmin(request);
          const url = new URL(request.url);
          const status = url.searchParams.get("status") ?? "All";
          const page = Number(url.searchParams.get("page") ?? "1") || 1;
          const pageSize = Number(url.searchParams.get("pageSize") ?? "12") || 12;

          const db = await getDB();
          return jsonResponse(await listAdminInquiries(db, { status, page, pageSize }));
        } catch (error) {
          return handleApiError(error);
        }
      },
      PATCH: async ({ request }) => {
        try {
          await requireAdmin(request);
          const body = (await request.json()) as {
            id?: string;
            status?: string;
            admin_notes?: string;
          };
          if (!body?.id) return jsonResponse({ error: "Inquiry ID is required." }, 400);
          const db = await getDB();
          await updateAdminInquiry(db, {
            id: body.id,
            status: body.status,
            admin_notes: body.admin_notes,
          });
          return jsonResponse({ ok: true });
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
