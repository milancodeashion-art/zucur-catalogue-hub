export interface D1Meta {
  changes?: number;
  duration?: number;
  last_row_id?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface KVNamespace {
  get(key: string, type: "text"): Promise<string | null>;
  get(key: string, type: "arrayBuffer"): Promise<ArrayBuffer | null>;
  getWithMetadata<Metadata = unknown>(
    key: string,
    type: "arrayBuffer",
  ): Promise<{ value: ArrayBuffer | null; metadata: Metadata | null }>;
  put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
    options?: { metadata?: Record<string, unknown> },
  ): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface CloudflareEnv {
  DB?: D1Database;
  CATALOGUE_KV?: KVNamespace;
  AUTH_SECRET?: string;
  WHATSAPP_GATEWAY_URL?: string;
  WHATSAPP_GATEWAY_SECRET?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

/**
 * Resolves Cloudflare Worker bindings from Nitro's global env or cloudflare:workers.
 */
export async function getCfEnv(): Promise<CloudflareEnv> {
  const g = globalThis as { __env__?: CloudflareEnv };
  if (g.__env__?.DB || g.__env__?.CATALOGUE_KV) {
    return g.__env__;
  }
  try {
    const cfWorkers = await import("cloudflare:workers");
    if (cfWorkers?.env) {
      return cfWorkers.env as CloudflareEnv;
    }
  } catch {
    // Not running inside workerd.
  }
  return g.__env__ ?? {};
}

export async function getDB(): Promise<D1Database> {
  const env = await getCfEnv();
  if (!env.DB) {
    throw new Error("Cloudflare D1 binding (DB) is not configured.");
  }
  return env.DB;
}

export async function getKV(): Promise<KVNamespace> {
  const env = await getCfEnv();
  if (!env.CATALOGUE_KV) {
    throw new Error("Cloudflare Workers KV binding (CATALOGUE_KV) is not configured.");
  }
  return env.CATALOGUE_KV;
}
