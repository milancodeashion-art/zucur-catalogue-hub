import type { CloudflareEnv } from "./cf";
import {
  getGatewayConfig,
  processStockAlertBatch,
  STOCK_ALERT_CRON_BATCH,
  WHATSAPP_DEFAULT_ORIGIN,
} from "./whatsapp-gateway";

export default function keepWarmPlugin(nitroApp: {
  hooks: {
    hook: (
      name: string,
      handler: (ctx: { env?: CloudflareEnv }) => Promise<void> | void,
    ) => void;
  };
}) {
  nitroApp.hooks.hook("cloudflare:scheduled", async ({ env }) => {
    try {
      const db = env?.DB;
      if (!db) return;
      const cfg = await getGatewayConfig(db, env);
      if (!cfg.url) return;

      await fetch(`${cfg.url}/health`, {
        signal: AbortSignal.timeout(10000),
      }).catch(() => {});

      await processStockAlertBatch({
        db,
        env,
        siteOrigin: WHATSAPP_DEFAULT_ORIGIN,
        limit: STOCK_ALERT_CRON_BATCH,
      });
    } catch (error) {
      console.warn("[KeepWarm] Scheduled job error:", error);
    }
  });
}
