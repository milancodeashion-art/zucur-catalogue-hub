-- Batch-wise queue fields for safe back-in-stock WhatsApp sending

ALTER TABLE stock_alert_subscriptions ADD COLUMN queued_at TEXT;
ALTER TABLE stock_alert_subscriptions ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stock_alert_subscriptions ADD COLUMN last_error TEXT;
ALTER TABLE stock_alert_subscriptions ADD COLUMN failed_at TEXT;

CREATE INDEX IF NOT EXISTS stock_alert_queue_idx
  ON stock_alert_subscriptions (queued_at, notified_at, failed_at, created_at);
