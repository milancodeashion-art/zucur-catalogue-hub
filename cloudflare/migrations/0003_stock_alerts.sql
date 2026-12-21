-- Back-in-stock WhatsApp alert subscriptions

CREATE TABLE IF NOT EXISTS stock_alert_subscriptions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  phone_10 TEXT NOT NULL,
  customer_name TEXT,
  source TEXT NOT NULL DEFAULT 'stock_alert',
  notified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (product_id, phone_10)
);

CREATE INDEX IF NOT EXISTS stock_alert_pending_idx
  ON stock_alert_subscriptions (product_id, notified_at);

-- Backfill pending alerts for products that are currently stock_out
INSERT OR IGNORE INTO stock_alert_subscriptions (id, product_id, phone_10, customer_name, source, created_at)
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  w.product_id,
  substr(replace(replace(replace(replace(replace(v.phone, '+', ''), ' ', ''), '-', ''), '(', ''), ')', ''), -10),
  v.name,
  'stock_alert',
  w.created_at
FROM whatsapp_enquiries w
JOIN visitors v ON v.id = w.visitor_id
JOIN products p ON p.id = w.product_id
WHERE w.enquiry_type = 'stock_alert'
  AND p.stock_status = 'stock_out'
  AND length(replace(replace(replace(replace(replace(v.phone, '+', ''), ' ', ''), '-', ''), '(', ''), ')', '')) >= 10;
