import bcrypt from "bcryptjs";
import { getRequest } from "@tanstack/react-start/server";
import { getCfEnv, getDB, type CloudflareEnv } from "./cf";

export const SESSION_COOKIE_NAME = "zucur_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  sub: string;
  email: string;
  exp: number;
}

export interface AuthUser {
  id: string;
  email: string;
  isAdmin: boolean;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function resolveSecret(env: CloudflareEnv): string {
  const secret = env.AUTH_SECRET || (typeof process !== "undefined" ? process.env["AUTH_SECRET"] : undefined);
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured in Worker secrets/environment.");
  }
  return secret;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signSessionToken(payload: SessionPayload, env: CloudflareEnv): Promise<string> {
  const secret = resolveSecret(env);
  const key = await importHmacKey(secret);
  const data = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return `${data}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifySessionToken(
  token: string,
  env: CloudflareEnv,
): Promise<SessionPayload | null> {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!data || !sig) return null;

  try {
    const secret = resolveSecret(env);
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(sig);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes as BufferSource,
      new TextEncoder().encode(data),
    );
    if (!ok) return null;
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(data))) as SessionPayload;
    if (!decoded?.sub || !decoded?.email || typeof decoded.exp !== "number") return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

function parseCookieHeader(cookieHeader: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    try {
      map.set(k, decodeURIComponent(v));
    } catch {
      map.set(k, v);
    }
  }
  return map;
}

export function buildSessionCookie(token: string, request: Request): string {
  const isHttps = new URL(request.url).protocol === "https:";
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearSessionCookie(request: Request): string {
  const isHttps = new URL(request.url).protocol === "https:";
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export async function createSessionForUser(
  user: { id: string; email: string },
  request: Request,
): Promise<string> {
  const env = await getCfEnv();
  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const token = await signSessionToken(payload, env);
  return buildSessionCookie(token, request);
}

export async function getSessionUser(request?: Request): Promise<AuthUser | null> {
  const req = request ?? getRequest();
  if (!req) return null;
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const token = cookies.get(SESSION_COOKIE_NAME);
  if (!token) return null;

  const env = await getCfEnv();
  const payload = await verifySessionToken(token, env);
  if (!payload) return null;

  const db = await getDB();
  const row = await db
    .prepare(
      `SELECT u.id, u.email,
        EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role = 'admin') AS is_admin
       FROM users u
       WHERE u.id = ?
       LIMIT 1`,
    )
    .bind(payload.sub)
    .first<{ id: string; email: string; is_admin: number }>();

  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    isAdmin: Boolean(row.is_admin),
  };
}

export async function requireAdmin(request?: Request): Promise<AuthUser> {
  const user = await getSessionUser(request);
  if (!user) {
    throw new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  if (!user.isAdmin) {
    throw new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { "content-type": "application/json" },
    });
  }
  return user;
}

export function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

export function handleApiError(error: unknown): Response {
  if (error instanceof Response) return error;
  console.error("[API Error]", error);
  const message = error instanceof Error ? error.message : "Internal server error";
  return jsonResponse({ error: message }, 500);
}
