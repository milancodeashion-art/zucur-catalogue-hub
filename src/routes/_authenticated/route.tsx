import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { apiFetch, type AuthUser } from "@/lib/api";

export const Route = createFileRoute("/_authenticated")({
  staticData: { sitemap: "exclude-subtree" },
  ssr: false,
  beforeLoad: async () => {
    const { user } = await apiFetch<{ user: AuthUser | null }>("/api/auth/session").catch(() => ({
      user: null,
    }));
    if (!user) throw redirect({ to: "/auth" });
    return { user };
  },
  component: () => <Outlet />,
});
