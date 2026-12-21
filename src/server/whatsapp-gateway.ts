import type { CloudflareEnv, D1Database, KVNamespace } from "./cf";

export const WHATSAPP_GREETING_MESSAGE = "Hello, This side from Zucur Mart";
export const WHATSAPP_SESSION_KV_KEY = "whatsapp-session:bundle";

export interface GatewayConfig {
  url: string;
  secret: string;
}

export interface GatewayStatusResponse {
  ok: boolean;
  status: "connecting" | "qr" | "connected" | "disconnected" | "unconfigured" | "unreachable";
  connectedPhone?: string | null;
  connectedName?: string | null;
  qrDataUrl?: string | null;
  lastError?: string | null;
}

function constantTimeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length || ab.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i]! ^ bb[i]!;
  }
  return diff === 0;
}

export async function getGatewayConfig(db: D1Database, env?: CloudflareEnv): Promise<GatewayConfig> {
  const row = await db
    .prepare(`SELECT whatsapp_gateway_url, whatsapp_gateway_secret FROM site_settings LIMIT 1`)
    .first<{ whatsapp_gateway_url: string | null; whatsapp_gateway_secret: string | null }>()
    .catch(() => null);

  const envUrl =
    env?.WHATSAPP_GATEWAY_URL ||
    (typeof process !== "undefined" ? process.env["WHATSAPP_GATEWAY_URL"] : undefined);
  const envSecret =
    env?.WHATSAPP_GATEWAY_SECRET ||
    (typeof process !== "undefined" ? process.env["WHATSAPP_GATEWAY_SECRET"] : undefined);

  const url = (row?.whatsapp_gateway_url || envUrl || "").trim().replace(/\/+$/, "");
  const secret = (row?.whatsapp_gateway_secret || envSecret || "").trim();
  return { url, secret };
}

export async function saveGatewayConfig(
  db: D1Database,
  input: { url: string; secret?: string | undefined },
): Promise<void> {
  const cleanUrl = input.url.trim().replace(/\/+$/, "");
  const cleanSecret = input.secret?.trim();
  const existing = await db
    .prepare(`SELECT id, whatsapp_gateway_secret FROM site_settings LIMIT 1`)
    .first<{ id: string; whatsapp_gateway_secret: string | null }>();

  const now = new Date().toISOString();
  if (existing) {
    const nextSecret = cleanSecret ? cleanSecret : existing.whatsapp_gateway_secret;
    await db
      .prepare(
        `UPDATE site_settings
         SET whatsapp_gateway_url = ?, whatsapp_gateway_secret = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(cleanUrl || null, nextSecret || null, now, existing.id)
      .run();
    return;
  }

  await db
    .prepare(
      `INSERT INTO site_settings (
         id, business_name, whatsapp_number, whatsapp_gateway_url, whatsapp_gateway_secret, updated_at
       ) VALUES (?, 'ZUCUR MART', '919000000000', ?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), cleanUrl || null, cleanSecret || null, now)
    .run();
}

export async function verifyGatewaySecret(
  request: Request,
  db: D1Database,
  env?: CloudflareEnv,
): Promise<boolean> {
  const provided = (request.headers.get("x-gateway-secret") || "").trim();
  if (!provided) return false;
  const cfg = await getGatewayConfig(db, env);
  const envSecret = (
    env?.WHATSAPP_GATEWAY_SECRET ||
    (typeof process !== "undefined" ? process.env["WHATSAPP_GATEWAY_SECRET"] : "") ||
    ""
  ).trim();
  if (cfg.secret && constantTimeEquals(provided, cfg.secret)) return true;
  if (envSecret && constantTimeEquals(provided, envSecret)) return true;
  return false;
}

export async function callGateway(
  cfg: GatewayConfig,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("x-gateway-secret", cfg.secret);
  if (init?.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return fetch(`${cfg.url}${path}`, {
    ...init,
    headers,
    signal: init?.signal ?? AbortSignal.timeout(12000),
  });
}

export function extractLast10Digits(phone: string): string | null {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.slice(-10);
}

export interface BulkInquiryMessageInput {
  customer_name: string;
  product_name: string | null;
  product_sku: string | null;
  required_quantity: number;
  company_name?: string | null;
  delivery_location?: string | null;
  message?: string | null;
}

export function buildBulkInquiryConfirmationMessage(input: BulkInquiryMessageInput): string {
  const name = input.customer_name.trim() || "Customer";
  const productLabel = input.product_name?.trim() || "Multiple / custom requirement";
  const skuLabel = input.product_sku?.trim();
  const productLine = skuLabel ? `${productLabel} (SKU: ${skuLabel})` : productLabel;
  const qty = Math.max(1, Math.round(input.required_quantity));

  const lines = [
    `Hello ${name},`,
    "",
    "Thank you for your bulk order inquiry with *ZUCUR MART*!",
    "Our wholesale team will connect with you very soon.",
    "",
    "*Your Inquiry Details:*",
    `• *Product:* ${productLine}`,
    `• *Required Quantity:* ${qty} Units`,
  ];

  if (input.company_name?.trim()) {
    lines.push(`• *Company:* ${input.company_name.trim()}`);
  }
  if (input.delivery_location?.trim()) {
    lines.push(`• *Delivery Location:* ${input.delivery_location.trim()}`);
  }
  if (input.message?.trim()) {
    lines.push(`• *Requirement:* ${input.message.trim().slice(0, 300)}`);
  }

  lines.push("");
  lines.push(
    "Please reply *Confirm* if the above product and quantity details are correct so we can share your wholesale quotation.",
  );
  lines.push("");
  lines.push("— *Team ZUCUR MART*");

  return lines.join("\n").slice(0, 1500);
}

export interface WhatsappLogMessageInput {
  visitor_name: string;
  enquiry_type: "product" | "stock_alert" | "general";
  product_name?: string | null;
  product_sku?: string | null;
  moq?: number | null;
}

export function buildWhatsappLogConfirmationMessage(input: WhatsappLogMessageInput): string {
  const name = input.visitor_name.trim() || "Customer";
  const productLabel = input.product_name?.trim();
  const skuLabel = input.product_sku?.trim();
  const productLine = productLabel
    ? skuLabel
      ? `${productLabel} (SKU: ${skuLabel})`
      : productLabel
    : null;

  if (input.enquiry_type === "stock_alert" && productLine) {
    const lines = [
      `Hello ${name},`,
      "",
      "Thank you for checking stock availability with *ZUCUR MART*!",
      "We have noted your restock request and our wholesale team will notify you as soon as fresh stock arrives.",
      "",
      "*Requested Product:*",
      `• *Product:* ${productLine}`,
      ...(input.moq ? [`• *MOQ:* ${input.moq} Units`] : []),
      "",
      "— *Team ZUCUR MART*",
    ];
    return lines.join("\n").slice(0, 1500);
  }

  if (input.enquiry_type === "product" && productLine) {
    const lines = [
      `Hello ${name},`,
      "",
      "Thank you for your product enquiry with *ZUCUR MART*!",
      "Our wholesale team will connect with you very soon with slab pricing and availability.",
      "",
      "*Enquired Product:*",
      `• *Product:* ${productLine}`,
      ...(input.moq ? [`• *MOQ:* ${input.moq} Units`] : []),
      "",
      "Please reply with your required quantity so we can prepare your wholesale quotation.",
      "",
      "— *Team ZUCUR MART*",
    ];
    return lines.join("\n").slice(0, 1500);
  }

  return [
    `Hello ${name},`,
    "",
    "Thank you for contacting *ZUCUR MART*!",
    "Our wholesale team will connect with you very soon. Please share the products and quantities you are looking for.",
    "",
    "— *Team ZUCUR MART*",
  ].join("\n");
}

export function buildVisitorWelcomeMessage(visitorName: string): string {
  const name = visitorName.trim() || "there";
  return [
    `Hello ${name},`,
    "",
    "This side from *ZUCUR MART*!",
    "Thank you for visiting our B2B wholesale catalogue.",
    "",
    "You can now browse wholesale prices, MOQ, and live stock availability across all categories. Reply here anytime if you need bulk rates or product assistance.",
    "",
    "— *Team ZUCUR MART*",
  ].join("\n");
}

export function buildBackInStockMessage(input: {
  customer_name?: string | null;
  product_name: string;
  product_sku: string;
  moq: number;
  product_url: string;
}): string {
  const name = input.customer_name?.trim() || "Customer";
  const sku = input.product_sku.trim();
  const productLine = sku ? `${input.product_name.trim()} (SKU: ${sku})` : input.product_name.trim();
  return [
    `Hello ${name},`,
    "",
    "Good news from *ZUCUR MART*!",
    "The product you inquired about is now *Back in Stock* and available for wholesale order:",
    "",
    `• *Product:* ${productLine}`,
    `• *MOQ:* ${Math.max(1, input.moq || 1)} Units`,
    `• *View Product:* ${input.product_url}`,
    "",
    "Reply here or place your bulk order inquiry anytime for wholesale rates and dispatch details.",
    "",
    "— *Team ZUCUR MART*",
  ]
    .join("\n")
    .slice(0, 1500);
}

export const WHATSAPP_DEFAULT_ORIGIN = "https://zucurmart.in";
export const STOCK_ALERT_IMMEDIATE_BATCH = 3;
export const STOCK_ALERT_CRON_BATCH = 5;
const STOCK_ALERT_MAX_ATTEMPTS = 2;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function subscribeStockAlert(
  db: D1Database,
  input: {
    productId: string;
    phone: string;
    customerName?: string | null;
    source: "stock_alert" | "bulk_inquiry";
  },
): Promise<void> {
  try {
    const phone10 = extractLast10Digits(input.phone);
    if (!phone10 || !input.productId) return;
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO stock_alert_subscriptions (
           id, product_id, phone_10, customer_name, source,
           notified_at, queued_at, attempts, last_error, failed_at, created_at
         ) VALUES (?, ?, ?, ?, ?, NULL, NULL, 0, NULL, NULL, ?)
         ON CONFLICT (product_id, phone_10) DO UPDATE SET
           notified_at = NULL,
           queued_at = NULL,
           attempts = 0,
           last_error = NULL,
           failed_at = NULL,
           customer_name = COALESCE(excluded.customer_name, stock_alert_subscriptions.customer_name),
           source = excluded.source,
           created_at = excluded.created_at`,
      )
      .bind(
        crypto.randomUUID(),
        input.productId,
        phone10,
        input.customerName?.trim() || null,
        input.source,
        now,
      )
      .run();
  } catch (err) {
    console.warn("[StockAlert] Failed to record subscription:", err);
  }
}

export async function queueBackInStockAlerts(db: D1Database, productId: string): Promise<number> {
  const now = new Date().toISOString();
  const res = await db
    .prepare(
      `UPDATE stock_alert_subscriptions
       SET queued_at = ?, attempts = 0, last_error = NULL, failed_at = NULL
       WHERE product_id = ? AND notified_at IS NULL`,
    )
    .bind(now, productId)
    .run();
  return res.meta?.changes ?? 0;
}

export async function cancelQueuedStockAlerts(db: D1Database, productId: string): Promise<void> {
  await db
    .prepare(
      `UPDATE stock_alert_subscriptions
       SET queued_at = NULL
       WHERE product_id = ? AND notified_at IS NULL`,
    )
    .bind(productId)
    .run()
    .catch(() => {});
}

export async function processStockAlertBatch(opts: {
  db: D1Database;
  env?: CloudflareEnv | undefined;
  siteOrigin?: string | undefined;
  limit: number;
  productId?: string | undefined;
}): Promise<{ sent: number; remaining: number }> {
  try {
    const cfg = await getGatewayConfig(opts.db, opts.env);
    if (!cfg.url || !cfg.secret) return { sent: 0, remaining: 0 };

    const whereParts = [
      "s.queued_at IS NOT NULL",
      "s.notified_at IS NULL",
      "s.failed_at IS NULL",
      "p.stock_status = 'available'",
      "p.active = 1",
    ];
    const params: unknown[] = [];
    if (opts.productId) {
      whereParts.push("s.product_id = ?");
      params.push(opts.productId);
    }
    const whereSql = whereParts.join(" AND ");

    const { results } = await opts.db
      .prepare(
        `SELECT s.id, s.phone_10, s.customer_name, s.attempts,
                p.name AS product_name, p.slug AS product_slug, p.sku AS product_sku, p.moq AS product_moq
         FROM stock_alert_subscriptions s
         JOIN products p ON p.id = s.product_id
         WHERE ${whereSql}
         ORDER BY s.queued_at ASC, s.created_at ASC
         LIMIT ?`,
      )
      .bind(...params, opts.limit)
      .all<{
        id: string;
        phone_10: string;
        customer_name: string | null;
        attempts: number;
        product_name: string;
        product_slug: string;
        product_sku: string;
        product_moq: number;
      }>();

    if (!results.length) return { sent: 0, remaining: 0 };

    // Verify WhatsApp gateway is connected before burning send attempts.
    const healthRes = await fetch(`${cfg.url}/health`, {
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const healthJson = healthRes?.ok
      ? ((await healthRes.json().catch(() => null)) as { status?: string } | null)
      : null;
    if (healthJson?.status !== "connected") {
      const countRow = await opts.db
        .prepare(
          `SELECT COUNT(*) AS count
           FROM stock_alert_subscriptions s
           JOIN products p ON p.id = s.product_id
           WHERE ${whereSql}`,
        )
        .bind(...params)
        .first<{ count: number }>();
      return { sent: 0, remaining: countRow?.count ?? results.length };
    }

    const origin = (opts.siteOrigin || WHATSAPP_DEFAULT_ORIGIN).replace(/\/+$/, "");
    let sent = 0;

    for (let i = 0; i < results.length; i++) {
      const sub = results[i]!;
      // Add randomized 2.5s - 4.0s spacing between messages to avoid burst/spam detection.
      if (i > 0) {
        await sleep(2500 + Math.floor(Math.random() * 1500));
      }

      try {
        const text = buildBackInStockMessage({
          customer_name: sub.customer_name,
          product_name: sub.product_name,
          product_sku: sub.product_sku,
          moq: sub.product_moq,
          product_url: `${origin}/products/${sub.product_slug}`,
        });
        const res = await callGateway(cfg, "/send", {
          method: "POST",
          body: JSON.stringify({ phone: sub.phone_10, text }),
          signal: AbortSignal.timeout(8000),
        });

        const now = new Date().toISOString();
        if (res.ok) {
          await opts.db
            .prepare(`UPDATE stock_alert_subscriptions SET notified_at = ?, last_error = NULL WHERE id = ?`)
            .bind(now, sub.id)
            .run()
            .catch(() => {});
          sent++;
        } else {
          const errPayload = (await res.json().catch(() => null)) as { error?: string } | null;
          const errMsg = errPayload?.error || `HTTP ${res.status}`;
          const nextAttempts = (sub.attempts ?? 0) + 1;
          const permanentFail = res.status === 400 || nextAttempts >= STOCK_ALERT_MAX_ATTEMPTS;
          await opts.db
            .prepare(
              `UPDATE stock_alert_subscriptions
               SET attempts = ?, last_error = ?, failed_at = ?
               WHERE id = ?`,
            )
            .bind(nextAttempts, errMsg.slice(0, 200), permanentFail ? now : null, sub.id)
            .run()
            .catch(() => {});
        }
      } catch (err) {
        const nextAttempts = (sub.attempts ?? 0) + 1;
        const now = new Date().toISOString();
        const errMsg = err instanceof Error ? err.message : String(err);
        await opts.db
          .prepare(
            `UPDATE stock_alert_subscriptions
             SET attempts = ?, last_error = ?, failed_at = ?
             WHERE id = ?`,
          )
          .bind(
            nextAttempts,
            errMsg.slice(0, 200),
            nextAttempts >= STOCK_ALERT_MAX_ATTEMPTS ? now : null,
            sub.id,
          )
          .run()
          .catch(() => {});
      }
    }

    const remRow = await opts.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM stock_alert_subscriptions s
         JOIN products p ON p.id = s.product_id
         WHERE ${whereSql}`,
      )
      .bind(...params)
      .first<{ count: number }>();

    return { sent, remaining: remRow?.count ?? 0 };
  } catch (err) {
    console.warn("[StockAlert] Batch processing failed safely:", err);
    return { sent: 0, remaining: 0 };
  }
}

/**
 * Non-blocking WhatsApp auto-send helper.
 * Never throws so visitor registration or bulk inquiry submission always succeeds.
 */
export async function sendAutoGreetingIfEligible(opts: {
  db: D1Database;
  kv?: KVNamespace | undefined;
  env?: CloudflareEnv | undefined;
  phone: string;
  source: "visitor_gate" | "bulk_inquiry" | "whatsapp_log";
  deduplicateLead: boolean;
  text?: string | undefined;
}): Promise<void> {
  try {
    const phone10 = extractLast10Digits(opts.phone);
    if (!phone10) return;

    const cfg = await getGatewayConfig(opts.db, opts.env);
    if (!cfg.url || !cfg.secret) return;

    const kvKey = `wa-lead:${phone10}`;
    if (opts.deduplicateLead) {
      if (opts.kv) {
        const kvSeen = await opts.kv.get(kvKey, "text").catch(() => null);
        if (kvSeen) return;
      }
      const dbSeen = await opts.db
        .prepare(`SELECT phone_10 FROM whatsapp_sent_leads WHERE phone_10 = ? LIMIT 1`)
        .bind(phone10)
        .first<{ phone_10: string }>();
      if (dbSeen) {
        if (opts.kv) await opts.kv.put(kvKey, "1").catch(() => {});
        return;
      }
    }

    const messageText = opts.text?.trim() || WHATSAPP_GREETING_MESSAGE;
    const res = await callGateway(cfg, "/send", {
      method: "POST",
      body: JSON.stringify({
        phone: phone10,
        text: messageText,
      }),
      signal: AbortSignal.timeout(4500),
    });

    if (!res.ok) return;

    const now = new Date().toISOString();
    await opts.db
      .prepare(
        `INSERT OR IGNORE INTO whatsapp_sent_leads (phone_10, source, sent_at) VALUES (?, ?, ?)`,
      )
      .bind(phone10, opts.source, now)
      .run()
      .catch(() => {});

    if (opts.kv) {
      await opts.kv.put(kvKey, "1").catch(() => {});
    }
  } catch (err) {
    console.warn("[WhatsApp Auto-Send] Skipped/failed safely:", err);
  }
}
