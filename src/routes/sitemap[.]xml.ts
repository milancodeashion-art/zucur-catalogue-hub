import { createFileRoute } from "@tanstack/react-router";

import { sitemapIndexResponse } from "@/lib/sitemap-response";

export const Route = createFileRoute("/sitemap.xml")({
  staticData: { sitemap: false },
  server: { handlers: { GET: sitemapIndexResponse } },
});
