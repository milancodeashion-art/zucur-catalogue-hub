/**
 * Shared SEO helpers: canonical URLs, per-page metadata and JSON-LD builders.
 * Metadata only — no visual or behavioural changes.
 */

export const SITE_URL = "https://zucurmart.in";
export const SITE_NAME = "Zucur Mart";
const DEFAULT_SOCIAL_IMAGE = `${SITE_URL}/zucurmart-footer-logo.png`;
export const GOOGLE_BUSINESS_PROFILE = "https://share.google/DBOMKhPlebvtBCjoF";

export const SOCIAL_PROFILES = [
  "https://t.me/Newindiacart",
  "https://www.instagram.com/zucur.mart?stkn=NXRrbjR0dmxtNTdk",
  "https://youtube.com/@zucurstore?si=CsGQLlbgf_ovwsiy",
];

/** Absolute, self-referencing URL for a route path. */
export function canonicalUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return new URL(clean, SITE_URL).href;
}

export interface SeoInput {
  title: string;
  description: string;
  path: string;
  /** Absolute https image URL only — relative or bundled assets are skipped. */
  image?: string | null;
  type?: "website" | "article" | "product";
  noindex?: boolean;
}

/** Returns the `meta` + `links` head fragment for one page. */
export function seoHead(input: SeoInput) {
  const url = canonicalUrl(input.path);
  const absoluteImage =
    input.image && /^https:\/\//.test(input.image) ? input.image : DEFAULT_SOCIAL_IMAGE;

  const meta: Array<Record<string, string>> = [
    { title: input.title },
    { name: "description", content: input.description },
    { property: "og:title", content: input.title },
    { property: "og:description", content: input.description },
    { property: "og:type", content: input.type ?? "website" },
    { property: "og:url", content: url },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: input.title },
    { name: "twitter:description", content: input.description },
  ];

  meta.push({ property: "og:image", content: absoluteImage });
  meta.push({ name: "twitter:image", content: absoluteImage });

  if (input.noindex) meta.push({ name: "robots", content: "noindex, follow" });

  return { meta, links: [{ rel: "canonical", href: url }] };
}

export interface Crumb {
  name: string;
  path: string;
}

/** BreadcrumbList JSON-LD for the given trail. */
export function breadcrumbSchema(crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: canonicalUrl(crumb.path),
    })),
  };
}

export const GOOGLE_MAPS_URL = "https://maps.app.goo.gl/JVinfRACWW1em3eu5";
export const GOOGLE_MAPS_PIN_PATH =
  "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z";
