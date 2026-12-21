import { createFileRoute } from "@tanstack/react-router";
import { getKV } from "@/server/cf";

function guessContentType(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "avif":
      return "image/avif";
    case "gif":
      return "image/gif";
    case "svg":
      return "image/svg+xml";
    default:
      return "image/jpeg";
  }
}

export const Route = createFileRoute("/api/public/images/$")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const raw = (params as Record<string, string>)["_splat"] ?? "";
        const path = raw.replace(/^\/+/, "");
        if (!path || path.includes("..")) {
          return new Response("Not found", { status: 404 });
        }

        // Check Cloudflare Edge Cache first to minimize Workers KV reads.
        const cache =
          typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
        const cacheKey = new Request(new URL(request.url).toString(), { method: "GET" });
        if (cache) {
          const cached = await cache.match(cacheKey);
          if (cached) return cached;
        }

        const kv = await getKV();
        const { value, metadata } = await kv.getWithMetadata<{ contentType?: string }>(
          path,
          "arrayBuffer",
        );
        if (!value) {
          return new Response("Not found", { status: 404 });
        }

        const response = new Response(value, {
          headers: {
            "content-type": metadata?.contentType || guessContentType(path),
            "cache-control": "public, max-age=31536000, immutable",
          },
        });

        if (cache) {
          const waitUntil = (request as Request & { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
          const putPromise = cache.put(cacheKey, response.clone()).catch(() => {});
          if (typeof waitUntil === "function") waitUntil(putPromise);
          else await putPromise;
        }

        return response;
      },
    },
  },
});
