import { createServerFn } from "@tanstack/react-start";

export const getCategoriesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getDB } = await import("@/server/cf");
  const { listPublicCategories } = await import("@/server/db");
  const db = await getDB();
  return listPublicCategories(db);
});

export const getProductsFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getDB } = await import("@/server/cf");
  const { listPublicProducts } = await import("@/server/db");
  const db = await getDB();
  return listPublicProducts(db);
});

export const getProductBySlugFn = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => input)
  .handler(async ({ data }) => {
    const { getDB } = await import("@/server/cf");
    const { getPublicProductBySlug } = await import("@/server/db");
    const db = await getDB();
    return getPublicProductBySlug(db, data.slug);
  });

export const getBannersFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getDB } = await import("@/server/cf");
  const { listPublicBanners } = await import("@/server/db");
  const db = await getDB();
  return listPublicBanners(db);
});

export const getSettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getDB } = await import("@/server/cf");
  const { getPublicSiteSettings } = await import("@/server/db");
  const db = await getDB();
  return getPublicSiteSettings(db);
});

export const registerVisitorFn = createServerFn({ method: "POST" })
  .inputValidator(
    (input: { name: string; phone: string; email?: string | null; visitorId?: string | null }) =>
      input,
  )
  .handler(async ({ data }) => {
    const { getCfEnv, getDB } = await import("@/server/cf");
    const { registerVisitorWithStatus } = await import("@/server/db");
    const {
      buildVisitorWelcomeMessage,
      sendAutoGreetingIfEligible,
    } = await import("@/server/whatsapp-gateway");
    const env = await getCfEnv();
    const db = await getDB();
    const { id: visitorId, isFirstVisit } = await registerVisitorWithStatus(db, data);

    if (isFirstVisit && !data.visitorId) {
      await sendAutoGreetingIfEligible({
        db,
        kv: env.CATALOGUE_KV,
        env,
        phone: data.phone,
        source: "visitor_gate",
        deduplicateLead: true,
        text: buildVisitorWelcomeMessage(data.name),
      });
    }

    return visitorId;
  });

export const logWhatsappEnquiryFn = createServerFn({ method: "POST" })
  .inputValidator(
    (input: {
      visitorId: string | null;
      productId: string | null;
      enquiryType: "product" | "stock_alert" | "general";
    }) => input,
  )
  .handler(async ({ data }) => {
    const { getCfEnv, getDB } = await import("@/server/cf");
    const { logWhatsappEnquiry } = await import("@/server/db");
    const {
      buildWhatsappLogConfirmationMessage,
      sendAutoGreetingIfEligible,
      subscribeStockAlert,
    } = await import("@/server/whatsapp-gateway");
    const env = await getCfEnv();
    const db = await getDB();
    await logWhatsappEnquiry(db, data);

    if (data.visitorId) {
      const [visitor, product] = await Promise.all([
        db
          .prepare(`SELECT name, phone FROM visitors WHERE id = ? LIMIT 1`)
          .bind(data.visitorId)
          .first<{ name: string; phone: string }>(),
        data.productId
          ? db
              .prepare(`SELECT name, sku, moq, stock_status FROM products WHERE id = ? LIMIT 1`)
              .bind(data.productId)
              .first<{ name: string; sku: string; moq: number; stock_status: string }>()
          : Promise.resolve(null),
      ]);

      if (visitor?.phone) {
        if (
          data.productId &&
          (data.enquiryType === "stock_alert" || product?.stock_status === "stock_out")
        ) {
          await subscribeStockAlert(db, {
            productId: data.productId,
            phone: visitor.phone,
            customerName: visitor.name,
            source: "stock_alert",
          });
        }
        await sendAutoGreetingIfEligible({
          db,
          kv: env.CATALOGUE_KV,
          env,
          phone: visitor.phone,
          source: "whatsapp_log",
          deduplicateLead: false,
          text: buildWhatsappLogConfirmationMessage({
            visitor_name: visitor.name,
            enquiry_type: data.enquiryType,
            product_name: product?.name ?? null,
            product_sku: product?.sku ?? null,
            moq: product?.moq ?? null,
          }),
        });
      }
    }

    return { ok: true };
  });

export const submitBulkInquiryFn = createServerFn({ method: "POST" })
  .inputValidator(
    (input: {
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
    }) => input,
  )
  .handler(async ({ data }) => {
    const { getCfEnv, getDB } = await import("@/server/cf");
    const { createBulkOrderInquiry } = await import("@/server/db");
    const {
      buildBulkInquiryConfirmationMessage,
      sendAutoGreetingIfEligible,
      subscribeStockAlert,
    } = await import("@/server/whatsapp-gateway");
    const env = await getCfEnv();
    const db = await getDB();
    await createBulkOrderInquiry(db, data);

    if (data.product_id) {
      const prod = await db
        .prepare(`SELECT stock_status FROM products WHERE id = ? LIMIT 1`)
        .bind(data.product_id)
        .first<{ stock_status: string }>();
      if (prod?.stock_status === "stock_out") {
        await subscribeStockAlert(db, {
          productId: data.product_id,
          phone: data.customer_phone,
          customerName: data.customer_name,
          source: "bulk_inquiry",
        });
      }
    }

    await sendAutoGreetingIfEligible({
      db,
      kv: env.CATALOGUE_KV,
      env,
      phone: data.customer_phone,
      source: "bulk_inquiry",
      deduplicateLead: false,
      text: buildBulkInquiryConfirmationMessage(data),
    });

    return { ok: true };
  });
