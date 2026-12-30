import type { SearchMetricRow, WorkerFetch } from "../types.js";

const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GSC_API_BASE = "https://searchconsole.googleapis.com/webmasters/v3/sites";

const encoder = new TextEncoder();

export interface GscConnectorConfig {
  clientEmail: string;
  privateKeyPem: string;
  siteUrl: string;
}

export interface GscSyncOptions {
  mode?: "incremental" | "backfill";
  now?: Date;
  maxRows?: number;
  fetcher?: WorkerFetch;
}

export interface GscApiRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

export interface GscSearchAnalyticsResponse {
  rows?: GscApiRow[];
  responseAggregationType?: string;
}

export function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? encoder.encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Decodes a PKCS#8 PEM private key (supporting escaped `\n` from Worker secrets)
 * into raw DER bytes using pure Web APIs (zero Node Buffer dependency).
 */
export function pemToArrayBuffer(pem: string): ArrayBuffer {
  const normalized = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, "")
    .replace(/-----END [A-Z0-9 ]+-----/g, "")
    .replace(/\s+/g, "");

  if (!normalized) {
    throw new Error("Empty or invalid PKCS#8 PEM private key");
  }

  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Creates an RS256-signed Google OAuth2 Service Account JWT using Web Crypto (`crypto.subtle`).
 */
export async function createGscJwt(
  clientEmail: string,
  privateKeyPem: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: GSC_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;

  const keyData = pemToArrayBuffer(privateKeyPem);
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    keyData,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signatureBuffer = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    encoder.encode(signingInput),
  );

  return `${signingInput}.${base64UrlEncode(new Uint8Array(signatureBuffer))}`;
}

export async function exchangeGscAccessToken(
  jwt: string,
  fetcher: WorkerFetch = fetch,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: jwt,
  });

  const response = await fetcher(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `GSC OAuth token exchange failed (${response.status}): ${errText.slice(0, 200)}`,
    );
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("GSC OAuth response missing access_token");
  }
  return data.access_token;
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Computes GSC query window:
 * - incremental: last 4 days (covers GSC's 2-3 day processing lag idempotently)
 * - backfill: up to 16 months (480 days), matching GSC's maximum API retention
 */
export function computeGscDateRange(
  mode: "incremental" | "backfill",
  now = new Date(),
): { startDate: string; endDate: string } {
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1),
  );
  const lookbackDays = mode === "backfill" ? 480 : 4;
  const start = new Date(end.getTime() - lookbackDays * 86_400_000);
  return {
    startDate: formatUtcDate(start),
    endDate: formatUtcDate(end),
  };
}

export function normalizeGscPageUrl(rawPage: string, fallbackOrigin: string): string {
  const trimmed = rawPage.trim();
  if (!trimmed) return fallbackOrigin;
  try {
    return new URL(trimmed).href;
  } catch {
    try {
      return new URL(trimmed, fallbackOrigin).href;
    } catch {
      return trimmed;
    }
  }
}

export function parseGscSearchAnalyticsRows(
  payload: GscSearchAnalyticsResponse,
  propertyId: number,
  fallbackOrigin: string,
): SearchMetricRow[] {
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const parsed: SearchMetricRow[] = [];

  for (const row of rows) {
    const keys = Array.isArray(row.keys) ? row.keys : [];
    const date = (keys[0] ?? "").trim();
    const rawPage = (keys[1] ?? "").trim();
    const query = (keys[2] ?? "").trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !rawPage) continue;

    const clicks = Math.max(0, Math.round(Number(row.clicks ?? 0)));
    const impressions = Math.max(0, Math.round(Number(row.impressions ?? 0)));
    const ctr =
      typeof row.ctr === "number" && Number.isFinite(row.ctr)
        ? Math.max(0, Math.min(1, row.ctr))
        : impressions > 0
          ? clicks / impressions
          : 0;
    const position =
      typeof row.position === "number" && Number.isFinite(row.position)
        ? Math.max(0, Number(row.position.toFixed(2)))
        : 0;

    parsed.push({
      property_id: propertyId,
      source: "gsc",
      date,
      page_url: normalizeGscPageUrl(rawPage, fallbackOrigin),
      query,
      clicks,
      impressions,
      ctr: Number(ctr.toFixed(4)),
      position,
    });
  }

  return parsed;
}

export function inferSiteOriginFromProperty(siteUrl: string): string {
  const trimmed = siteUrl.trim();
  if (trimmed.startsWith("sc-domain:")) {
    const domain = trimmed.slice("sc-domain:".length).replace(/^\/+|\/+$/g, "");
    return `https://${domain}`;
  }
  try {
    return new URL(trimmed).origin;
  } catch {
    return `https://${trimmed.replace(/^https?:\/\//i, "").split("/")[0] || "example.com"}`;
  }
}

export async function fetchGscMetrics(
  config: GscConnectorConfig,
  propertyId: number,
  options: GscSyncOptions = {},
): Promise<{
  rows: SearchMetricRow[];
  startDate: string;
  endDate: string;
}> {
  const fetcher = options.fetcher ?? fetch;
  const mode = options.mode ?? "incremental";
  const maxRows = Math.max(1, Math.min(options.maxRows ?? 50_000, 100_000));
  const { startDate, endDate } = computeGscDateRange(mode, options.now);

  const jwt = await createGscJwt(
    config.clientEmail,
    config.privateKeyPem,
    options.now ? Math.floor(options.now.getTime() / 1000) : undefined,
  );
  const accessToken = await exchangeGscAccessToken(jwt, fetcher);

  const endpoint = `${GSC_API_BASE}/${encodeURIComponent(config.siteUrl)}/searchAnalytics/query`;
  const fallbackOrigin = inferSiteOriginFromProperty(config.siteUrl);
  const allRows: SearchMetricRow[] = [];
  const pageSize = Math.min(25_000, maxRows);

  for (let startRow = 0; startRow < maxRows; startRow += pageSize) {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        startDate,
        endDate,
        dimensions: ["date", "page", "query"],
        rowLimit: pageSize,
        startRow,
        dataState: "final",
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(
        `GSC Search Analytics query failed (${response.status}): ${errText.slice(0, 200)}`,
      );
    }

    const payload = (await response.json()) as GscSearchAnalyticsResponse;
    const batch = parseGscSearchAnalyticsRows(payload, propertyId, fallbackOrigin);
    allRows.push(...batch);
    if ((payload.rows?.length ?? 0) < pageSize) break;
  }

  return { rows: allRows, startDate, endDate };
}
