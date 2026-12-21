import { createFileRoute } from "@tanstack/react-router";
import { getDB } from "@/server/cf";
import {
  createSessionForUser,
  handleApiError,
  jsonResponse,
  verifyPassword,
} from "@/server/auth";

export const Route = createFileRoute("/api/auth/login")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json().catch(() => null)) as {
            email?: string;
            password?: string;
          } | null;
          const email = body?.email?.trim().toLowerCase() ?? "";
          const password = body?.password ?? "";
          if (!email || password.length < 6) {
            return jsonResponse({ error: "Enter your email and password." }, 400);
          }

          const db = await getDB();
          const row = await db
            .prepare(
              `SELECT u.id, u.email, u.password_hash,
                EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role = 'admin') AS is_admin
               FROM users u
               WHERE LOWER(u.email) = ?
               LIMIT 1`,
            )
            .bind(email)
            .first<{ id: string; email: string; password_hash: string; is_admin: number }>();

          if (!row) {
            return jsonResponse({ error: "Invalid email or password." }, 401);
          }

          const ok = await verifyPassword(password, row.password_hash);
          if (!ok) {
            return jsonResponse({ error: "Invalid email or password." }, 401);
          }

          const cookie = await createSessionForUser({ id: row.id, email: row.email }, request);
          return jsonResponse(
            { user: { id: row.id, email: row.email, isAdmin: Boolean(row.is_admin) } },
            200,
            { "set-cookie": cookie },
          );
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
