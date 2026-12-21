import { createFileRoute } from "@tanstack/react-router";
import { buildClearSessionCookie, jsonResponse } from "@/server/auth";

export const Route = createFileRoute("/api/auth/logout")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        return jsonResponse({ ok: true }, 200, {
          "set-cookie": buildClearSessionCookie(request),
        });
      },
    },
  },
});
