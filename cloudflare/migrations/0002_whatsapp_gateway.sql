-- Add WhatsApp Gateway settings and lead deduplication tracking

ALTER TABLE site_settings ADD COLUMN whatsapp_gateway_url TEXT;
ALTER TABLE site_settings ADD COLUMN whatsapp_gateway_secret TEXT;

CREATE TABLE IF NOT EXISTS whatsapp_sent_leads (
  phone_10 TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
