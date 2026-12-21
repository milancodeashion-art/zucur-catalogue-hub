import type { D1Database } from "./cf";
import type { Banner, Category, Product, ProductImage, SiteSettings, StockStatus } from "@/lib/catalog";

interface RawCategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image: string | null;
  display_order: number;
  active: number;
  featured: number;
}

interface RawProductRow {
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
  stock_status: string;
  featured: number;
  active: number;
  created_at: string;
  category_name: string | null;
  category_slug: string | null;
}

interface RawBannerRow {
  id: string;
  image: string;
  title: string | null;
  description: string | null;
  button_text: string | null;
  button_link: string | null;
  display_order: number;
  active: number;
}

function mapCategory(row: RawCategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    image: row.image,
    display_order: row.display_order,
    active: Boolean(row.active),
    featured: Boolean(row.featured),
  };
}

function mapBanner(row: RawBannerRow): Banner {
  return {
    id: row.id,
    image: row.image,
    title: row.title,
    description: row.description,
    button_text: row.button_text,
    button_link: row.button_link,
    display_order: row.display_order,
    active: Boolean(row.active),
  };
}

async function fetchProductImagesMap(
  db: D1Database,
  productIds: string[],
): Promise<Map<string, ProductImage[]>> {
  const map = new Map<string, ProductImage[]>();
  if (productIds.length === 0) return map;

  const CHUNK = 80;
  for (let i = 0; i < productIds.length; i += CHUNK) {
    const chunk = productIds.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => "?").join(", ");
    const { results } = await db
      .prepare(
        `SELECT product_id, image_url, display_order
         FROM product_images
         WHERE product_id IN (${placeholders})
         ORDER BY display_order ASC`,
      )
      .bind(...chunk)
      .all<{ product_id: string; image_url: string; display_order: number }>();

    for (const img of results) {
      const list = map.get(img.product_id) ?? [];
      list.push({ image_url: img.image_url, display_order: img.display_order });
      map.set(img.product_id, list);
    }
  }
  return map;
}

async function hydrateProducts(db: D1Database, rows: RawProductRow[]): Promise<Product[]> {
  const imgMap = await fetchProductImagesMap(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((row) => ({
    id: row.id,
    category_id: row.category_id,
    name: row.name,
    slug: row.slug,
    sku: row.sku,
    description: row.description,
    specifications: row.specifications,
    price: row.price,
    discounted_price: row.discounted_price,
    moq: row.moq,
    stock_status: (row.stock_status === "stock_out" ? "stock_out" : "available") as StockStatus,
    featured: Boolean(row.featured),
    active: Boolean(row.active),
    created_at: row.created_at,
    category:
      row.category_name && row.category_slug
        ? { name: row.category_name, slug: row.category_slug }
        : null,
    product_images: imgMap.get(row.id) ?? [],
  }));
}

export async function listPublicCategories(db: D1Database): Promise<Category[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, slug, description, image, display_order, active, featured
       FROM categories
       WHERE active = 1
       ORDER BY display_order ASC`,
    )
    .all<RawCategoryRow>();
  return results.map(mapCategory);
}

export async function listPublicProducts(db: D1Database): Promise<Product[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.category_id, p.name, p.slug, p.sku, p.description, p.specifications,
              p.price, p.discounted_price, p.moq, p.stock_status, p.featured, p.active, p.created_at,
              c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.active = 1
       ORDER BY p.created_at DESC`,
    )
    .all<RawProductRow>();
  return hydrateProducts(db, results);
}

export async function getPublicProductBySlug(db: D1Database, slug: string): Promise<Product | null> {
  const row = await db
    .prepare(
      `SELECT p.id, p.category_id, p.name, p.slug, p.sku, p.description, p.specifications,
              p.price, p.discounted_price, p.moq, p.stock_status, p.featured, p.active, p.created_at,
              c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.slug = ? AND p.active = 1
       LIMIT 1`,
    )
    .bind(slug)
    .first<RawProductRow>();
  if (!row) return null;
  const list = await hydrateProducts(db, [row]);
  return list[0] ?? null;
}

export async function listPublicBanners(db: D1Database): Promise<Banner[]> {
  const { results } = await db
    .prepare(
      `SELECT id, image, title, description, button_text, button_link, display_order, active
       FROM banners
       WHERE active = 1
       ORDER BY display_order ASC`,
    )
    .all<RawBannerRow>();
  return results.map(mapBanner);
}

export async function getPublicSiteSettings(db: D1Database): Promise<SiteSettings | null> {
  const row = await db
    .prepare(
      `SELECT id, business_name, whatsapp_number, email, phone, address, business_hours,
              default_whatsapp_message, currency
       FROM site_settings
       LIMIT 1`,
    )
    .first<SiteSettings>();
  return row ?? null;
}

export async function listSitemapEntries(db: D1Database): Promise<{
  categories: Array<{ slug: string; updated_at: string }>;
  products: Array<{ slug: string; updated_at: string }>;
}> {
  const [cats, prods] = await Promise.all([
    db
      .prepare(`SELECT slug, updated_at FROM categories WHERE active = 1 ORDER BY slug ASC`)
      .all<{ slug: string; updated_at: string }>(),
    db
      .prepare(`SELECT slug, updated_at FROM products WHERE active = 1 ORDER BY slug ASC`)
      .all<{ slug: string; updated_at: string }>(),
  ]);
  return { categories: cats.results, products: prods.results };
}

export async function registerVisitorWithStatus(
  db: D1Database,
  input: { name: string; phone: string; email?: string | null; visitorId?: string | null },
): Promise<{ id: string; isFirstVisit: boolean }> {
  const now = new Date().toISOString();
  if (input.visitorId) {
    const existing = await db
      .prepare(`SELECT id FROM visitors WHERE id = ? LIMIT 1`)
      .bind(input.visitorId)
      .first<{ id: string }>();
    if (existing) {
      await db
        .prepare(`UPDATE visitors SET last_visit = ?, visit_count = visit_count + 1 WHERE id = ?`)
        .bind(now, existing.id)
        .run();
      return { id: existing.id, isFirstVisit: false };
    }
  }

  const cleanName = input.name.trim();
  const cleanPhone = input.phone.trim();
  if (cleanName.length < 2 || cleanPhone.length < 6) {
    throw new Error("Name and phone are required");
  }
  const cleanEmail = input.email?.trim() ? input.email.trim().slice(0, 150) : null;

  const byPhone = await db
    .prepare(`SELECT id, email FROM visitors WHERE phone = ? LIMIT 1`)
    .bind(cleanPhone)
    .first<{ id: string; email: string | null }>();
  if (byPhone) {
    await db
      .prepare(
        `UPDATE visitors
         SET last_visit = ?, visit_count = visit_count + 1, name = ?, email = COALESCE(?, email)
         WHERE id = ?`,
      )
      .bind(now, cleanName.slice(0, 100), cleanEmail, byPhone.id)
      .run();
    return { id: byPhone.id, isFirstVisit: false };
  }

  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO visitors (id, name, phone, email, first_visit, last_visit, visit_count)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
    )
    .bind(id, cleanName.slice(0, 100), cleanPhone.slice(0, 30), cleanEmail, now, now)
    .run();
  return { id, isFirstVisit: true };
}

export async function registerVisitor(
  db: D1Database,
  input: { name: string; phone: string; email?: string | null; visitorId?: string | null },
): Promise<string> {
  const res = await registerVisitorWithStatus(db, input);
  return res.id;
}

export async function logWhatsappEnquiry(
  db: D1Database,
  input: { visitorId: string | null; productId: string | null; enquiryType: "product" | "stock_alert" | "general" },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO whatsapp_enquiries (id, visitor_id, product_id, enquiry_type, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.visitorId ?? null,
      input.productId ?? null,
      input.enquiryType,
      new Date().toISOString(),
    )
    .run();
}

export async function createBulkOrderInquiry(
  db: D1Database,
  input: {
    visitor_id: string | null;
    product_id: string | null;
    product_name: string | null;
    product_sku: string | null;
    company_name: string | null;
    required_quantity: number;
    customer_name: string;
    customer_phone: string;
    customer_email: string | null;
    delivery_location: string | null;
    message: string | null;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO bulk_order_inquiries (
         id, visitor_id, product_id, product_name, product_sku, company_name,
         required_quantity, customer_name, customer_phone, customer_email,
         delivery_location, message, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.visitor_id,
      input.product_id,
      input.product_name,
      input.product_sku,
      input.company_name,
      Math.max(1, Math.round(input.required_quantity)),
      input.customer_name,
      input.customer_phone,
      input.customer_email,
      input.delivery_location,
      input.message,
      now,
      now,
    )
    .run();
}

export async function getAdminDashboardData(db: D1Database) {
  const [counts, stockOut, recent] = await Promise.all([
    db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM products) AS products,
          (SELECT COUNT(*) FROM visitors) AS visitors,
          (SELECT COUNT(*) FROM whatsapp_enquiries) AS whatsapp,
          (SELECT COUNT(*) FROM bulk_order_inquiries) AS bulk`,
      )
      .first<{ products: number; visitors: number; whatsapp: number; bulk: number }>(),
    db
      .prepare(`SELECT COUNT(*) AS count FROM products WHERE stock_status = 'stock_out'`)
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT id, product_name, customer_name, company_name, required_quantity, status, created_at
         FROM bulk_order_inquiries
         ORDER BY created_at DESC
         LIMIT 6`,
      )
      .all<{
        id: string;
        product_name: string | null;
        customer_name: string;
        company_name: string | null;
        required_quantity: number;
        status: string;
        created_at: string;
      }>(),
  ]);

  return {
    stats: {
      products: counts?.products ?? 0,
      visitors: counts?.visitors ?? 0,
      whatsapp: counts?.whatsapp ?? 0,
      bulk: counts?.bulk ?? 0,
      stockOut: stockOut?.count ?? 0,
    },
    recent: recent.results,
  };
}

export async function listAdminCategories(
  db: D1Database,
  opts: { all?: boolean; page?: number; pageSize?: number },
) {
  if (opts.all) {
    const { results } = await db
      .prepare(
        `SELECT id, name, slug, description, image, display_order, active, featured
         FROM categories
         ORDER BY display_order ASC`,
      )
      .all<RawCategoryRow>();
    return { rows: results.map(mapCategory), count: results.length };
  }
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, opts.pageSize ?? 10));
  const offset = (page - 1) * pageSize;

  const [totalRow, rowsRes] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS count FROM categories`).first<{ count: number }>(),
    db
      .prepare(
        `SELECT id, name, slug, description, image, display_order, active, featured
         FROM categories
         ORDER BY display_order ASC
         LIMIT ? OFFSET ?`,
      )
      .bind(pageSize, offset)
      .all<RawCategoryRow>(),
  ]);

  return {
    rows: rowsRes.results.map(mapCategory),
    count: totalRow?.count ?? 0,
  };
}

export async function saveAdminCategory(
  db: D1Database,
  input: {
    id?: string | undefined;
    name: string;
    slug: string;
    description: string | null;
    image: string | null;
    display_order: number;
    active: boolean;
    featured: boolean;
  },
) {
  const now = new Date().toISOString();
  if (input.id) {
    await db
      .prepare(
        `UPDATE categories
         SET name = ?, slug = ?, description = ?, image = ?, display_order = ?,
             active = ?, featured = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        input.name,
        input.slug,
        input.description,
        input.image,
        input.display_order,
        input.active ? 1 : 0,
        input.featured ? 1 : 0,
        now,
        input.id,
      )
      .run();
    return input.id;
  }

  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO categories (
         id, name, slug, description, image, display_order, active, featured, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.name,
      input.slug,
      input.description,
      input.image,
      input.display_order,
      input.active ? 1 : 0,
      input.featured ? 1 : 0,
      now,
      now,
    )
    .run();
  return id;
}

export async function deleteAdminCategory(db: D1Database, id: string) {
  await db.prepare(`DELETE FROM categories WHERE id = ?`).bind(id).run();
}

export async function listAdminProducts(
  db: D1Database,
  opts: { search?: string; stock?: "all" | "available" | "stock_out"; page?: number; pageSize?: number },
) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, opts.pageSize ?? 12));
  const offset = (page - 1) * pageSize;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (opts.stock && opts.stock !== "all") {
    whereClauses.push("p.stock_status = ?");
    params.push(opts.stock);
  }

  const term = opts.search?.trim() ?? "";
  if (term) {
    const like = `%${term}%`;
    const orParts = [
      "p.name LIKE ?",
      "p.sku LIKE ?",
      "COALESCE(p.description, '') LIKE ?",
      "COALESCE(c.name, '') LIKE ?",
    ];
    params.push(like, like, like, like);
    const numeric = Number(term);
    if (Number.isFinite(numeric)) {
      orParts.push("p.price = ?", "p.discounted_price = ?");
      params.push(numeric, numeric);
    }
    whereClauses.push(`(${orParts.join(" OR ")})`);
  }

  const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(" AND ")}` : "";

  const [countRow, rowsRes] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         ${whereSql}`,
      )
      .bind(...params)
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT p.id, p.category_id, p.name, p.slug, p.sku, p.description, p.specifications,
                p.price, p.discounted_price, p.moq, p.stock_status, p.featured, p.active, p.created_at,
                c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         ${whereSql}
         ORDER BY p.created_at DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(...params, pageSize, offset)
      .all<RawProductRow>(),
  ]);

  return {
    rows: await hydrateProducts(db, rowsRes.results),
    count: countRow?.count ?? 0,
  };
}

export async function saveAdminProduct(
  db: D1Database,
  input: {
    id?: string | undefined;
    name: string;
    slug: string;
    sku: string;
    category_id: string | null;
    description: string | null;
    specifications: string | null;
    price: number | null;
    discounted_price: number | null;
    moq: number;
    stock_status: "available" | "stock_out";
    featured: boolean;
    active: boolean;
    images: string[];
  },
) {
  const now = new Date().toISOString();
  let productId = input.id;

  if (productId) {
    await db
      .prepare(
        `UPDATE products
         SET name = ?, slug = ?, sku = ?, category_id = ?, description = ?, specifications = ?,
             price = ?, discounted_price = ?, moq = ?, stock_status = ?, featured = ?, active = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        input.name,
        input.slug,
        input.sku,
        input.category_id,
        input.description,
        input.specifications,
        input.price,
        input.discounted_price,
        Math.max(1, input.moq || 1),
        input.stock_status,
        input.featured ? 1 : 0,
        input.active ? 1 : 0,
        now,
        productId,
      )
      .run();
  } else {
    productId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO products (
           id, name, slug, sku, category_id, description, specifications,
           price, discounted_price, moq, stock_status, featured, active, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        productId,
        input.name,
        input.slug,
        input.sku,
        input.category_id,
        input.description,
        input.specifications,
        input.price,
        input.discounted_price,
        Math.max(1, input.moq || 1),
        input.stock_status,
        input.featured ? 1 : 0,
        input.active ? 1 : 0,
        now,
        now,
      )
      .run();
  }

  const statements = [
    db.prepare(`DELETE FROM product_images WHERE product_id = ?`).bind(productId),
    ...input.images.map((image_url, index) =>
      db
        .prepare(
          `INSERT INTO product_images (id, product_id, image_url, display_order, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), productId, image_url, index, now),
    ),
  ];
  await db.batch(statements);
  return productId;
}

export async function deleteAdminProduct(db: D1Database, id: string) {
  await db.prepare(`DELETE FROM products WHERE id = ?`).bind(id).run();
}

export async function listAdminBanners(db: D1Database, page = 1, pageSize = 10) {
  const safePage = Math.max(1, page);
  const safeSize = Math.max(1, Math.min(100, pageSize));
  const offset = (safePage - 1) * safeSize;

  const [countRow, rowsRes] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS count FROM banners`).first<{ count: number }>(),
    db
      .prepare(
        `SELECT id, image, title, description, button_text, button_link, display_order, active
         FROM banners
         ORDER BY display_order ASC
         LIMIT ? OFFSET ?`,
      )
      .bind(safeSize, offset)
      .all<RawBannerRow>(),
  ]);

  return { rows: rowsRes.results.map(mapBanner), count: countRow?.count ?? 0 };
}

export async function saveAdminBanner(
  db: D1Database,
  input: {
    id?: string | undefined;
    image: string;
    title: string | null;
    description: string | null;
    button_text: string | null;
    button_link: string | null;
    display_order: number;
    active: boolean;
  },
) {
  const now = new Date().toISOString();
  if (input.id) {
    await db
      .prepare(
        `UPDATE banners
         SET image = ?, title = ?, description = ?, button_text = ?, button_link = ?,
             display_order = ?, active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        input.image,
        input.title,
        input.description,
        input.button_text,
        input.button_link,
        input.display_order,
        input.active ? 1 : 0,
        now,
        input.id,
      )
      .run();
    return input.id;
  }
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO banners (
         id, image, title, description, button_text, button_link,
         display_order, active, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.image,
      input.title,
      input.description,
      input.button_text,
      input.button_link,
      input.display_order,
      input.active ? 1 : 0,
      now,
      now,
    )
    .run();
  return id;
}

export async function toggleAdminBanner(db: D1Database, id: string, active: boolean) {
  await db
    .prepare(`UPDATE banners SET active = ?, updated_at = ? WHERE id = ?`)
    .bind(active ? 1 : 0, new Date().toISOString(), id)
    .run();
}

export async function deleteAdminBanner(db: D1Database, id: string) {
  await db.prepare(`DELETE FROM banners WHERE id = ?`).bind(id).run();
}

export async function listAdminInquiries(
  db: D1Database,
  opts: { status?: string; page?: number; pageSize?: number },
) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, opts.pageSize ?? 12));
  const offset = (page - 1) * pageSize;

  const hasFilter = opts.status && opts.status !== "All";
  const whereSql = hasFilter ? `WHERE status = ?` : "";
  const params = hasFilter ? [opts.status] : [];

  const [countRow, rowsRes] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS count FROM bulk_order_inquiries ${whereSql}`)
      .bind(...params)
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT * FROM bulk_order_inquiries ${whereSql}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(...params, pageSize, offset)
      .all<Record<string, unknown>>(),
  ]);

  return { rows: rowsRes.results, count: countRow?.count ?? 0 };
}

export async function updateAdminInquiry(
  db: D1Database,
  input: { id: string; status?: string | undefined; admin_notes?: string | undefined },
) {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (input.status !== undefined) {
    sets.push("status = ?");
    params.push(input.status);
  }
  if (input.admin_notes !== undefined) {
    sets.push("admin_notes = ?");
    params.push(input.admin_notes);
  }
  if (sets.length === 0) return;
  sets.push("updated_at = ?");
  params.push(new Date().toISOString(), input.id);

  await db
    .prepare(`UPDATE bulk_order_inquiries SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...params)
    .run();
}

export async function listAdminVisitors(db: D1Database, page = 1, pageSize = 15) {
  const safePage = Math.max(1, page);
  const safeSize = Math.max(1, Math.min(100, pageSize));
  const offset = (safePage - 1) * safeSize;

  const [countRow, rowsRes] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS count FROM visitors`).first<{ count: number }>(),
    db
      .prepare(
        `SELECT v.id, v.name, v.phone, v.email, v.first_visit, v.last_visit, v.visit_count,
                (SELECT COUNT(*) FROM whatsapp_enquiries w WHERE w.visitor_id = v.id) AS enquiries
         FROM visitors v
         ORDER BY v.last_visit DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(safeSize, offset)
      .all<{
        id: string;
        name: string;
        phone: string;
        email: string | null;
        first_visit: string;
        last_visit: string;
        visit_count: number;
        enquiries: number;
      }>(),
  ]);

  return { rows: rowsRes.results, count: countRow?.count ?? 0 };
}

export async function listAdminWhatsappEnquiries(
  db: D1Database,
  opts: { fromIso: string; toIso: string; sort?: "newest" | "oldest"; page?: number; pageSize?: number },
) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, opts.pageSize ?? 15));
  const offset = (page - 1) * pageSize;
  const order = opts.sort === "oldest" ? "ASC" : "DESC";

  const [countRow, rowsRes] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS count FROM whatsapp_enquiries WHERE created_at >= ? AND created_at <= ?`,
      )
      .bind(opts.fromIso, opts.toIso)
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT w.id, w.enquiry_type, w.created_at,
                v.name AS visitor_name, v.phone AS visitor_phone,
                p.name AS product_name, p.sku AS product_sku
         FROM whatsapp_enquiries w
         LEFT JOIN visitors v ON v.id = w.visitor_id
         LEFT JOIN products p ON p.id = w.product_id
         WHERE w.created_at >= ? AND w.created_at <= ?
         ORDER BY w.created_at ${order}
         LIMIT ? OFFSET ?`,
      )
      .bind(opts.fromIso, opts.toIso, pageSize, offset)
      .all<{
        id: string;
        enquiry_type: string;
        created_at: string;
        visitor_name: string | null;
        visitor_phone: string | null;
        product_name: string | null;
        product_sku: string | null;
      }>(),
  ]);

  const rows = rowsRes.results.map((r) => ({
    id: r.id,
    enquiry_type: r.enquiry_type,
    created_at: r.created_at,
    visitors: r.visitor_name ? { name: r.visitor_name, phone: r.visitor_phone ?? "" } : null,
    products: r.product_name ? { name: r.product_name, sku: r.product_sku ?? "" } : null,
  }));

  return { rows, count: countRow?.count ?? 0 };
}

export async function saveAdminSiteSettings(
  db: D1Database,
  input: {
    id?: string;
    business_name: string;
    whatsapp_number: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    business_hours: string | null;
    default_whatsapp_message: string | null;
    currency: string;
  },
) {
  const now = new Date().toISOString();
  if (input.id) {
    await db
      .prepare(
        `UPDATE site_settings
         SET business_name = ?, whatsapp_number = ?, email = ?, phone = ?, address = ?,
             business_hours = ?, default_whatsapp_message = ?, currency = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        input.business_name,
        input.whatsapp_number,
        input.email,
        input.phone,
        input.address,
        input.business_hours,
        input.default_whatsapp_message,
        input.currency,
        now,
        input.id,
      )
      .run();
    return input.id;
  }
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO site_settings (
         id, business_name, whatsapp_number, email, phone, address,
         business_hours, default_whatsapp_message, currency, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.business_name,
      input.whatsapp_number,
      input.email,
      input.phone,
      input.address,
      input.business_hours,
      input.default_whatsapp_message,
      input.currency,
      now,
    )
    .run();
  return id;
}
