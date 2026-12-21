import { queryOptions } from "@tanstack/react-query";

import { imageSrc } from "@/lib/upload";
import {
  getBannersFn,
  getCategoriesFn,
  getProductBySlugFn,
  getProductsFn,
  getSettingsFn,
} from "@/lib/catalog.functions";

export type StockStatus = "available" | "stock_out";

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image: string | null;
  display_order: number;
  active: boolean;
  featured: boolean;
}

export interface ProductImage {
  image_url: string;
  display_order: number;
}

export interface Product {
  id: string;
  category_id: string | null;
  name: string;
  slug: string;
  sku: string;
  description: string | null;
  specifications: string | null;
  price: number | null;
  discounted_price: number | null;
  moq: number;
  stock_status: StockStatus;
  featured: boolean;
  active: boolean;
  created_at: string;
  category: { name: string; slug: string } | null;
  product_images: ProductImage[];
}

export interface SiteSettings {
  id: string;
  business_name: string;
  whatsapp_number: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  business_hours: string | null;
  default_whatsapp_message: string | null;
  currency: string;
}

export const categoriesQuery = queryOptions({
  queryKey: ["categories"],
  queryFn: (): Promise<Category[]> => getCategoriesFn(),
});

export const productsQuery = queryOptions({
  queryKey: ["products"],
  queryFn: (): Promise<Product[]> => getProductsFn(),
});

export function productQuery(slug: string) {
  return queryOptions({
    queryKey: ["product", slug],
    queryFn: (): Promise<Product | null> => getProductBySlugFn({ data: { slug } }),
  });
}

export const settingsQuery = queryOptions({
  queryKey: ["site-settings"],
  queryFn: (): Promise<SiteSettings | null> => getSettingsFn(),
});

export function productImage(product: Pick<Product, "product_images">): string | null {
  const sorted = [...(product.product_images ?? [])].sort(
    (a, b) => a.display_order - b.display_order,
  );
  return imageSrc(sorted[0]?.image_url ?? null);
}

export function formatPrice(price: number | null, currency = "INR"): string {
  if (price === null || price === undefined) return "Price on request";
  const symbol = currency === "INR" ? "₹" : currency === "USD" ? "$" : `${currency} `;
  return `${symbol}${Number(price).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/** The price a buyer actually pays: discounted price when set, otherwise the regular price. */
export function effectivePrice(product: Pick<Product, "price" | "discounted_price">): number | null {
  return product.discounted_price ?? product.price ?? null;
}

export function hasDiscount(product: Pick<Product, "price" | "discounted_price">): boolean {
  return (
    product.discounted_price !== null &&
    product.discounted_price !== undefined &&
    product.price !== null &&
    product.price !== undefined &&
    product.discounted_price < product.price
  );
}

export interface Banner {
  id: string;
  image: string;
  title: string | null;
  description: string | null;
  button_text: string | null;
  button_link: string | null;
  display_order: number;
  active: boolean;
}

export const bannersQuery = queryOptions({
  queryKey: ["banners"],
  queryFn: (): Promise<Banner[]> => getBannersFn(),
});
