import { createFileRoute } from "@tanstack/react-router";
import { getDB } from "@/server/cf";
import {
  createSessionForUser,
  handleApiError,
  hashPassword,
  jsonResponse,
} from "@/server/auth";

export const Route = createFileRoute("/api/auth/signup")({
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
          if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || password.length < 6) {
            return jsonResponse(
              { error: "Enter a valid email and a password of at least 6 characters." },
              400,
            );
          }

          const db = await getDB();
          const existing = await db
            .prepare(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`)
            .bind(email)
            .first<{ id: string }>();
          if (existing) {
            return jsonResponse({ error: "An account with this email already exists." }, 409);
          }

          const userId = crypto.randomUUID();
          const passwordHash = await hashPassword(password);
          const now = new Date().toISOString();

          const adminCount = await db
            .prepare(`SELECT COUNT(*) AS count FROM user_roles WHERE role = 'admin'`)
            .first<{ count: number }>();
          const isFirstAdmin = (adminCount?.count ?? 0) === 0;

          const stmts = [
            db
              .prepare(
                `INSERT INTO users (id, email, password_hash, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?)`,
              )
              .bind(userId, email, passwordHash, now, now),
          ];

          if (isFirstAdmin) {
            stmts.push(
              db
                .prepare(
                  `INSERT INTO user_roles (id, user_id, role, created_at)
                   VALUES (?, ?, 'admin', ?)`,
                )
                .bind(crypto.randomUUID(), userId, now),
            );
          }

          await db.batch(stmts);

          const cookie = await createSessionForUser({ id: userId, email }, request);
          return jsonResponse(
            { user: { id: userId, email, isAdmin: isFirstAdmin } },
            201,
            { "set-cookie": cookie },
          );
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
