import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Pagination } from "@/components/admin/Pagination";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";

interface BulkInquiryRow {
  id: string;
  product_name: string | null;
  product_sku: string | null;
  required_quantity: number;
  customer_name: string;
  company_name: string | null;
  customer_phone: string;
  customer_email: string | null;
  delivery_location: string | null;
  message: string | null;
  status: string;
  admin_notes: string | null;
  created_at: string;
}

export const Route = createFileRoute("/_authenticated/admin/inquiries")({
  staticData: { sitemap: false },
  component: AdminInquiries,
});

const STATUSES = ["New", "Contacted", "In Progress", "Completed", "Cancelled"] as const;
const PAGE_SIZE = 12;

function AdminInquiries() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<string>("All");
  const [page, setPage] = useState(1);
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    setPage(1);
  }, [filter]);

  const inquiries = useQuery({
    queryKey: ["admin-inquiries", filter, page],
    queryFn: () => {
      const params = new URLSearchParams({
        status: filter,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      return apiFetch<{ rows: BulkInquiryRow[]; count: number }>(`/api/admin/inquiries?${params}`);
    },
  });

  const update = useMutation({
    mutationFn: async (input: { id: string; status?: string; admin_notes?: string }) => {
      await apiFetch("/api/admin/inquiries", {
        method: "PATCH",
        body: JSON.stringify(input),
      });
    },
    onSuccess: () => {
      toast.success("Inquiry updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-inquiries"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rows = inquiries.data?.rows ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-navy">Bulk order inquiries</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Track and progress every wholesale enquiry.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["All", ...STATUSES] as string[]).map((status) => (
          <Button
            key={status}
            size="sm"
            variant={filter === status ? "default" : "outline"}
            onClick={() => setFilter(status)}
          >
            {status}
          </Button>
        ))}
      </div>

      {inquiries.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length ? (
        <div className="grid gap-4">
          {rows.map((row) => (
            <div key={row.id} className="rounded-lg border border-border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-display text-base font-bold text-navy">
                    {row.product_name ?? "General enquiry"}
                    {row.product_sku ? (
                      <span className="ml-2 text-xs font-medium text-muted-foreground">
                        {row.product_sku}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {row.required_quantity} units · {row.customer_name}
                    {row.company_name ? ` · ${row.company_name}` : ""}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {row.customer_phone}
                    {row.customer_email ? ` · ${row.customer_email}` : ""}
                    {row.delivery_location ? ` · ${row.delivery_location}` : ""}
                  </p>
                  {row.message ? (
                    <p className="mt-2 max-w-2xl text-sm text-foreground">{row.message}</p>
                  ) : null}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="text-xs text-muted-foreground">
                    {new Date(row.created_at).toLocaleString()}
                  </span>
                  <select
                    className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                    value={row.status}
                    onChange={(e) => update.mutate({ id: row.id, status: e.target.value })}
                  >
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-4 grid gap-2">
                <Textarea
                  rows={2}
                  placeholder="Internal notes"
                  value={notes[row.id] ?? row.admin_notes ?? ""}
                  onChange={(e) => setNotes({ ...notes, [row.id]: e.target.value })}
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      update.mutate({
                        id: row.id,
                        admin_notes: notes[row.id] ?? row.admin_notes ?? "",
                      })
                    }
                  >
                    Save notes
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No inquiries in this view.</p>
      )}

      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={inquiries.data?.count ?? 0}
        onPageChange={setPage}
        label="inquiries"
      />
    </div>
  );
}
