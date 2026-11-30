import { createClient } from "@supabase/supabase-js";
import { getRouterInstance } from "@tanstack/react-start";

import {
  isSitemapRouteIncluded,
  sitemapIndexXML,
  sitemapPathForLocation,
  sitemapXML,
  splitSitemapEntries,
  SITEMAP_MAX_BYTES,
  SITEMAP_MAX_URLS,
  SITEMAP_STATIC_PATHS,
  type SitemapEntry,
} from "@/lib/sitemap";

const BASE_URL = "https://zucurmart.in";
const PRODUCT_ROUTE_ID = "/products/$slug";
const CATEGORY_ROUTE_ID = "/categories/$slug";
const PAGE_SIZE = 1000;
const XML_HEADERS = {
  "Content-Type": "application/xml; charset=utf-8",
  "Cache-Control": "public, max-age=300, stale-while-revalidate=300",
};

type SitemapPart = "pages" | "categories" | "products";

interface SitemapData {
  pages: SitemapEntry[];
  categories: SitemapEntry[];
  products: SitemapEntry[];
}

function publicClient() {
  const key =
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ??
    process.env["SUPABASE_PUBLISHABLE_KEY"] ??
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  const url =
    import.meta.env["VITE_SUPABASE_URL"] ??
    process.env["SUPABASE_URL"] ??
    process.env["VITE_SUPABASE_URL"];
  if (!key || !url) throw new Error("Public Supabase configuration is missing");

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

function lastmodDate(value: string | null | undefined): string {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date().toISOString().slice(0, 10) : date.toISOString().slice(0, 10);
}

function dynamicPath(router: Awaited<ReturnType<typeof getRouterInstance>>, routeId: string, slug: string) {
  const to = routeId === PRODUCT_ROUTE_ID ? "/products/$slug" : "/categories/$slug";
  const location = router.buildLocation({
    to,
    params: { slug },
    search: () => ({}),
    hash: "",
  });
  return sitemapPathForLocation(router, location, routeId);
}

async function fetchSitemapData(): Promise<SitemapData> {
  const router = await getRouterInstance();
  const data: SitemapData = {
    pages: SITEMAP_STATIC_PATHS.map((path) => ({ path })),
    categories: [],
    products: [],
  };
  const includeCategories = isSitemapRouteIncluded(router.routesById[CATEGORY_ROUTE_ID]);
  const includeProducts = isSitemapRouteIncluded(router.routesById[PRODUCT_ROUTE_ID]);
  if (!includeCategories && !includeProducts) return data;

  const supabase = publicClient();
  if (includeCategories) {
    for (let offset = 0; ; ) {
      const { data: rows, error } = await supabase
        .from("categories")
        .select("slug, updated_at")
        .eq("active", true)
        .order("slug")
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw error;
      if (!rows?.length) break;
      for (const row of rows) {
        const path = dynamicPath(router, CATEGORY_ROUTE_ID, row.slug);
        if (path) data.categories.push({ path, lastmod: lastmodDate(row.updated_at) });
      }
      offset += rows.length;
    }
  }

  if (includeProducts) {
    for (let offset = 0; ; ) {
      const { data: rows, error } = await supabase
        .from("products")
        .select("slug, updated_at")
        .eq("active", true)
        .order("slug")
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw error;
      if (!rows?.length) break;
      for (const row of rows) {
        const path = dynamicPath(router, PRODUCT_ROUTE_ID, row.slug);
        if (path) data.products.push({ path, lastmod: lastmodDate(row.updated_at) });
      }
      offset += rows.length;
    }
  }
  return data;
}

function xmlResponse(xml: string, status = 200, headers: Record<string, string> = XML_HEADERS) {
  return new Response(xml, { status, headers });
}

function xmlErrorResponse(error: unknown) {
  console.error("Sitemap generation failed", error);
  return xmlResponse(sitemapXML(BASE_URL, []), 503, {
    ...XML_HEADERS,
    "Cache-Control": "no-store",
  });
}

function categoryPartPath(index: number, total: number) {
  return total === 1 ? "/sitemap-categories.xml" : `/sitemap-categories-${index + 1}.xml`;
}

function getPartEntries(data: SitemapData, part: SitemapPart, page: number): SitemapEntry[] | undefined {
  if (part === "pages") return page === 1 ? data.pages : undefined;
  const source = part === "categories" ? data.categories : data.products;
  const chunks = splitSitemapEntries(source);
  return chunks[page - 1];
}

export async function sitemapIndexResponse() {
  try {
    const data = await fetchSitemapData();
    const entries = [...data.pages, ...data.categories, ...data.products];
    const isOversized =
      entries.length > SITEMAP_MAX_URLS ||
      (entries.length <= SITEMAP_MAX_URLS &&
        new TextEncoder().encode(sitemapXML(BASE_URL, entries)).length > SITEMAP_MAX_BYTES);

    if (!isOversized) return xmlResponse(sitemapXML(BASE_URL, entries));

    const categoryChunks = splitSitemapEntries(data.categories);
    const productChunks = splitSitemapEntries(data.products);
    const paths = ["/sitemap-pages.xml"];
    categoryChunks.forEach((_, index) => paths.push(categoryPartPath(index, categoryChunks.length)));
    productChunks.forEach((_, index) => paths.push(`/sitemap-products-${index + 1}.xml`));
    return xmlResponse(sitemapIndexXML(BASE_URL, paths));
  } catch (error) {
    return xmlErrorResponse(error);
  }
}

export async function sitemapPartResponse(part: SitemapPart, page = 1) {
  try {
    if (!Number.isInteger(page) || page < 1) return xmlResponse(sitemapXML(BASE_URL, []), 404);
    const data = await fetchSitemapData();
    const entries = getPartEntries(data, part, page);
    if (!entries) return xmlResponse(sitemapXML(BASE_URL, []), 404);
    return xmlResponse(sitemapXML(BASE_URL, entries));
  } catch (error) {
    return xmlErrorResponse(error);
  }
}
