const ALLOWED = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/avif", "image/gif"];
const MAX_BYTES = 10 * 1024 * 1024;
const LEGACY_PREFIX = "/api/public/images/";
const SUPABASE_PUBLIC_REGEX =
  /^https?:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\/catalogue\/(.+)$/;

/** Uploads one image to Cloudflare R2 and returns the public URL path to store in D1. */
export async function uploadImage(file: File, folder: "products" | "categories" | "banners") {
  if (!ALLOWED.includes(file.type.toLowerCase())) {
    throw new Error("Unsupported image format. Please use JPG, PNG, WEBP, AVIF or GIF.");
  }
  if (file.size > MAX_BYTES) {
    throw new Error("Image is too large. Please upload a file under 10 MB.");
  }

  const body = new FormData();
  body.append("file", file);
  body.append("folder", folder);

  const res = await fetch("/api/admin/upload", {
    method: "POST",
    credentials: "same-origin",
    body,
  });

  if (!res.ok) {
    let message = "Image upload failed. Please try again.";
    try {
      const err = (await res.json()) as { error?: string };
      if (err?.error) message = err.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  const data = (await res.json()) as { url: string };
  return data.url;
}

/** Public Worker URL for a key inside the R2 catalogue bucket. */
export function publicUrl(path: string): string {
  const clean = path.replace(/^\/+/, "");
  return `${LEGACY_PREFIX}${clean}`;
}

/**
 * Resolves any stored image reference to a directly loadable URL.
 * Maps legacy Supabase Storage URLs and bare keys onto `/api/public/images/...`.
 */
export function imageSrc(value: string | null | undefined): string | null {
  if (!value) return null;
  const legacySupa = value.match(SUPABASE_PUBLIC_REGEX);
  if (legacySupa?.[1]) return publicUrl(legacySupa[1]);
  if (value.startsWith(LEGACY_PREFIX)) return value;
  if (/^(https?:)?\/\//.test(value) || value.startsWith("/") || value.startsWith("data:")) return value;
  return publicUrl(value);
}

export async function uploadImages(files: File[], folder: "products" | "categories" | "banners") {
  const urls: string[] = [];
  for (const file of files) urls.push(await uploadImage(file, folder));
  return urls;
}
