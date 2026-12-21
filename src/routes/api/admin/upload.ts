import { createFileRoute } from "@tanstack/react-router";
import { handleApiError, jsonResponse, requireAdmin } from "@/server/auth";
import { getKV } from "@/server/cf";

const ALLOWED = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);
const ALLOWED_FOLDERS = new Set(["products", "categories", "banners"]);
const MAX_BYTES = 10 * 1024 * 1024;

export const Route = createFileRoute("/api/admin/upload")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          await requireAdmin(request);
          const form = await request.formData();
          const file = form.get("file");
          const rawFolder = form.get("folder");
          const folder = typeof rawFolder === "string" && ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : null;

          if (!folder) {
            return jsonResponse({ error: "Invalid upload folder." }, 400);
          }
          if (!(file instanceof File)) {
            return jsonResponse({ error: "No image file provided." }, 400);
          }
          if (!ALLOWED.has(file.type.toLowerCase())) {
            return jsonResponse(
              { error: "Unsupported image format. Please use JPG, PNG, WEBP, AVIF or GIF." },
              400,
            );
          }
          if (file.size > MAX_BYTES) {
            return jsonResponse(
              { error: "Image is too large. Please upload a file under 10 MB." },
              400,
            );
          }

          const ext =
            (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
          const key = `${folder}/${crypto.randomUUID()}.${ext}`;

          const kv = await getKV();
          await kv.put(key, await file.arrayBuffer(), {
            metadata: { contentType: file.type },
          });

          return jsonResponse({ url: `/api/public/images/${key}` }, 201);
        } catch (error) {
          return handleApiError(error);
        }
      },
    },
  },
});
