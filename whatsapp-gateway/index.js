import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";

const PORT = Number(process.env.PORT || 3001);
const GATEWAY_SECRET = (process.env.GATEWAY_SECRET || "").trim();
const WORKER_URL = (process.env.WORKER_URL || "").trim().replace(/\/+$/, "");
const AUTH_DIR = path.resolve(process.env.AUTH_DIR || "./auth_info");

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const baileysLogger = logger.child({ module: "baileys" }, { level: "warn" });

let sock = null;
let status = "connecting"; // "connecting" | "qr" | "connected" | "disconnected"
let qrDataUrl = null;
let connectedPhone = null;
let connectedName = null;
let lastError = null;
let reconnectTimer = null;
let syncTimer = null;
let reconnectAttempt = 0;
let isShuttingDown = false;
let isLoggingOut = false;

function json(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function isAuthorized(req) {
  if (!GATEWAY_SECRET) return false;
  const provided = String(req.headers["x-gateway-secret"] || "");
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(GATEWAY_SECRET, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

function extractPhoneFromJid(jid) {
  if (!jid) return null;
  const base = String(jid).split("@")[0] || "";
  const phone = base.split(":")[0] || "";
  return phone || null;
}

function clearLocalAuthDir() {
  try {
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  } catch (err) {
    logger.warn({ err }, "Failed to clear auth_info directory");
  }
  fs.mkdirSync(AUTH_DIR, { recursive: true });
}

async function restoreRemoteSession() {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  if (!WORKER_URL || !GATEWAY_SECRET) {
    logger.warn("WORKER_URL or GATEWAY_SECRET not set; skipping remote session restore");
    return;
  }
  try {
    const res = await fetch(`${WORKER_URL}/api/whatsapp/session`, {
      method: "GET",
      headers: { "x-gateway-secret": GATEWAY_SECRET },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "Remote session restore returned non-OK");
      return;
    }
    const data = await res.json();
    const files = data?.files;
    if (!files || typeof files !== "object") return;
    let count = 0;
    for (const [name, content] of Object.entries(files)) {
      if (!name || name.includes("..") || /[/\\]/.test(name)) continue;
      if (typeof content !== "string") continue;
      fs.writeFileSync(path.join(AUTH_DIR, name), content, "utf8");
      count++;
    }
    logger.info({ count }, "Restored Baileys session files from Worker");
  } catch (err) {
    logger.warn({ err: String(err) }, "Failed to restore remote session");
  }
}

async function syncRemoteSession() {
  if (!WORKER_URL || !GATEWAY_SECRET || isLoggingOut) return;
  try {
    if (!fs.existsSync(AUTH_DIR)) return;
    const entries = fs.readdirSync(AUTH_DIR, { withFileTypes: true });
    const files = {};
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
      const filePath = path.join(AUTH_DIR, entry.name);
      files[entry.name] = fs.readFileSync(filePath, "utf8");
    }
    if (Object.keys(files).length === 0) return;

    const res = await fetch(`${WORKER_URL}/api/whatsapp/session`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-gateway-secret": GATEWAY_SECRET,
      },
      body: JSON.stringify({ files }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "Remote session sync returned non-OK");
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "Failed to sync remote session");
  }
}

function scheduleRemoteSync(delayMs = 1500) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void syncRemoteSession();
  }, delayMs);
}

async function clearRemoteSession() {
  if (!WORKER_URL || !GATEWAY_SECRET) return;
  try {
    await fetch(`${WORKER_URL}/api/whatsapp/session`, {
      method: "DELETE",
      headers: { "x-gateway-secret": GATEWAY_SECRET },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    logger.warn({ err: String(err) }, "Failed to clear remote session");
  }
}

function scheduleReconnect(delayMs) {
  if (isShuttingDown || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startSocket();
  }, delayMs);
}

async function startSocket() {
  if (isShuttingDown) return;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  try {
    status = "connecting";
    fs.mkdirSync(AUTH_DIR, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch {
      version = undefined;
    }

    const socket = makeWASocket({
      ...(version ? { version } : {}),
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
      },
      logger: baileysLogger,
      browser: Browsers.ubuntu("Chrome"),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    sock = socket;

    socket.ev.on("creds.update", async () => {
      try {
        await saveCreds();
        scheduleRemoteSync(1500);
      } catch (err) {
        logger.error({ err: String(err) }, "Failed saving Baileys creds");
      }
    });

    socket.ev.on("connection.update", async (update) => {
      if (sock !== socket) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          status = "qr";
          connectedPhone = null;
          connectedName = null;
          lastError = null;
          logger.info("Generated fresh WhatsApp QR code");
        } catch (err) {
          lastError = `QR render error: ${String(err)}`;
        }
      }

      if (connection === "open") {
        reconnectAttempt = 0;
        status = "connected";
        qrDataUrl = null;
        connectedPhone = extractPhoneFromJid(socket.user?.id);
        connectedName = socket.user?.name || null;
        lastError = null;
        logger.info({ connectedPhone, connectedName }, "WhatsApp connected");
        scheduleRemoteSync(500);
      }

      if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const message = lastDisconnect?.error?.message || "Connection closed";
        connectedPhone = null;
        connectedName = null;

        if (isLoggingOut || statusCode === DisconnectReason.loggedOut) {
          logger.warn({ statusCode }, "WhatsApp logged out; clearing session and regenerating QR");
          status = "disconnected";
          qrDataUrl = null;
          lastError = isLoggingOut ? null : "Logged out from WhatsApp";
          sock = null;
          clearLocalAuthDir();
          await clearRemoteSession();
          isLoggingOut = false;
          scheduleReconnect(1000);
          return;
        }

        reconnectAttempt++;
        const backoff = Math.min(15000, 2000 * reconnectAttempt);
        status = "connecting";
        lastError = message;
        logger.warn({ statusCode, message, backoff }, "WhatsApp disconnected; reconnecting");
        scheduleReconnect(backoff);
      }
    });
  } catch (err) {
    reconnectAttempt++;
    const backoff = Math.min(15000, 2000 * reconnectAttempt);
    status = "disconnected";
    lastError = err instanceof Error ? err.message : String(err);
    logger.error({ err: lastError }, "Failed to start WhatsApp socket");
    scheduleReconnect(backoff);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return json(res, 200, {
      ok: true,
      status,
      connectedPhone,
    });
  }

  if (!isAuthorized(req)) {
    return json(res, 401, { ok: false, error: "Unauthorized" });
  }

  if (req.method === "GET" && url.pathname === "/status") {
    return json(res, 200, {
      ok: true,
      status,
      connectedPhone,
      connectedName,
      qrDataUrl,
      lastError,
    });
  }

  if (req.method === "POST" && url.pathname === "/send") {
    try {
      const body = await readJsonBody(req);
      const phone = normalizePhone(body?.phone);
      const text = typeof body?.text === "string" ? body.text.trim() : "";

      if (phone.length < 10 || phone.length > 15) {
        return json(res, 400, { ok: false, error: "Invalid phone number" });
      }
      if (!text) {
        return json(res, 400, { ok: false, error: "Message text is required" });
      }
      if (!sock || status !== "connected") {
        return json(res, 503, { ok: false, error: "WhatsApp is not connected" });
      }

      const [check] = await sock.onWhatsApp(phone);
      if (!check?.exists || !check?.jid) {
        return json(res, 400, { ok: false, error: "Phone number is not registered on WhatsApp" });
      }

      const sent = await sock.sendMessage(check.jid, { text });
      scheduleRemoteSync(500);

      return json(res, 200, {
        ok: true,
        messageId: sent?.key?.id ?? null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to send WhatsApp message";
      logger.error({ err: message }, "POST /send failed");
      return json(res, 500, { ok: false, error: message });
    }
  }

  if (req.method === "POST" && url.pathname === "/logout") {
    try {
      isLoggingOut = true;
      const current = sock;
      sock = null;
      status = "disconnected";
      qrDataUrl = null;
      connectedPhone = null;
      connectedName = null;
      lastError = null;
      if (current) {
        await current.logout().catch(() => {});
        try {
          current.end(undefined);
        } catch {}
      }
      clearLocalAuthDir();
      await clearRemoteSession();
      isLoggingOut = false;
      scheduleReconnect(500);
      return json(res, 200, { ok: true });
    } catch (err) {
      isLoggingOut = false;
      return json(res, 500, { ok: false, error: String(err) });
    }
  }

  return json(res, 404, { ok: false, error: "Not found" });
});

async function boot() {
  if (!GATEWAY_SECRET) {
    logger.warn("GATEWAY_SECRET is empty! All protected endpoints will reject requests.");
  }
  await restoreRemoteSession();
  server.listen(PORT, "0.0.0.0", () => {
    logger.info({ port: PORT }, "WhatsApp gateway listening");
  });
  await startSocket();
}

process.on("SIGTERM", () => {
  isShuttingDown = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (syncTimer) clearTimeout(syncTimer);
  void syncRemoteSession().finally(() => {
    server.close(() => process.exit(0));
  });
});

void boot();
