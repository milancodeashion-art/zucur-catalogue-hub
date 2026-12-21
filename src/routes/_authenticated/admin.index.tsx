import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, ClipboardList, MessageCircle, Package, Users } from "lucide-react";

import { apiFetch } from "@/lib/api";

export const Route = createFileRoute("/_authenticated/admin/")({
  staticData: { sitemap: false },
  component: AdminDashboard,
});

interface DashboardResponse {
  stats: {
    products: number;
    visitors: number;
    whatsapp: number;
    bulk: number;
    stockOut: number;
  };
  recent: Array<{
    id: string;
    product_name: string | null;
    customer_name: string;
    company_name: string | null;
    required_quantity: number;
    status: string;
    created_at: string;
  }>;
}

function AdminDashboard() {
  const { data } = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: () => apiFetch<DashboardResponse>("/api/admin/dashboard"),
  });

  const cards = [
    { label: "Total Products", value: data?.stats.products, icon: Package },
    { label: "Stock Out", value: data?.stats.stockOut, icon: AlertTriangle },
    { label: "Visitors", value: data?.stats.visitors, icon: Users },
    { label: "WhatsApp Enquiries", value: data?.stats.whatsapp, icon: MessageCircle },
    { label: "Bulk Inquiries", value: data?.stats.bulk, icon: ClipboardList },
  ];

  const recent = data?.recent ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-navy">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Catalogue and enquiry activity at a glance.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => (
          <div key={card.label} className="rounded-lg border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {card.label}
              </p>
              <card.icon className="size-4 text-primary" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-navy">
              {card.value ?? "—"}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-display text-base font-bold text-navy">Latest bulk inquiries</h2>
          <Link to="/admin/inquiries" className="text-sm font-medium text-primary hover:underline">
            View all
          </Link>
        </div>
        <div className="divide-y divide-border">
          {recent.length ? (
            recent.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="font-medium text-navy">{row.product_name}</span>
                <span className="text-muted-foreground">· {row.required_quantity} units</span>
                <span className="text-muted-foreground">
                  · {row.customer_name}
                  {row.company_name ? ` (${row.company_name})` : ""}
                </span>
                <span className="ml-auto rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-navy">
                  {row.status}
                </span>
              </div>
            ))
          ) : (
            <p className="px-4 py-6 text-sm text-muted-foreground">No inquiries yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
