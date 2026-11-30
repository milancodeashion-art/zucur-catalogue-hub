import { createFileRoute } from "@tanstack/react-router";

import { sitemapPartResponse } from "@/lib/sitemap-response";

export const Route = createFileRoute("/sitemap-products-$page.xml")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: ({ params }) => sitemapPartResponse("products", Number(params.page)),
    },
  },
});
