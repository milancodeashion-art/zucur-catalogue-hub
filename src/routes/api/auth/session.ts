import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser, handleApiError, jsonResponse } from "@/server/auth";

export const Route = createFileRoute("/api/auth/session")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const user = await getSessionUser(request);
          return jsonResponse({ user });
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
