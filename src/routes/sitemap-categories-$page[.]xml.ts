import { createFileRoute } from "@tanstack/react-router";

import { sitemapPartResponse } from "@/lib/sitemap-response";

export const Route = createFileRoute("/sitemap-categories-$page.xml")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: ({ params }) => sitemapPartResponse("categories", Number(params.page)),
    },
  },
});
