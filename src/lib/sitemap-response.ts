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
import { getDB } from "@/server/cf";
import { listSitemapEntries } from "@/server/db";

const BASE_URL = "https://zucurmart.in";
const PRODUCT_ROUTE_ID = "/products/$slug";
const CATEGORY_ROUTE_ID = "/categories/$slug";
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

  const db = await getDB();
  const entries = await listSitemapEntries(db);

  if (includeCategories) {
    for (const row of entries.categories) {
      const path = dynamicPath(router, CATEGORY_ROUTE_ID, row.slug);
      if (path) data.categories.push({ path, lastmod: lastmodDate(row.updated_at) });
    }
  }

  if (includeProducts) {
    for (const row of entries.products) {
      const path = dynamicPath(router, PRODUCT_ROUTE_ID, row.slug);
      if (path) data.products.push({ path, lastmod: lastmodDate(row.updated_at) });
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
