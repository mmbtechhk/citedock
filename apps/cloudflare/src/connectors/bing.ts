import type { SearchMetricRow, WorkerFetch } from "../types.js";

const BING_API_BASE = "https://ssl.bing.com/webmaster/api.svc/json";

export interface BingConnectorConfig {
  apiKey: string;
  siteUrl: string;
}

export interface BingSyncOptions {
  fetcher?: WorkerFetch;
}

export interface BingStatItem {
  Date?: string;
  Query?: string;
  Url?: string;
  Page?: string;
  Clicks?: number;
  Impressions?: number;
  AvgClickPosition?: number;
  AvgImpressionPosition?: number;
}

export interface BingApiResponse {
  d?: BingStatItem[];
}

/**
 * Parses Bing Webmaster Tools Microsoft JSON date strings (`/Date(1704067200000-0800)/`)
 * as well as standard ISO dates into `YYYY-MM-DD`.
 */
export function parseBingDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const dotNetMatch = /\/Date\((-?\d+)(?:[+-]\d{4})?\)\//.exec(trimmed);
  if (dotNetMatch?.[1]) {
    const ms = Number(dotNetMatch[1]);
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return null;
}

function normalizePosition(item: BingStatItem): number {
  const raw =
    typeof item.AvgImpressionPosition === "number" && item.AvgImpressionPosition > 0
      ? item.AvgImpressionPosition
      : typeof item.AvgClickPosition === "number" && item.AvgClickPosition > 0
        ? item.AvgClickPosition
        : 0;
  return Number(Math.max(0, raw).toFixed(2));
}

export function parseBingPageStats(
  payload: BingApiResponse,
  propertyId: number,
  fallbackSiteUrl: string,
): SearchMetricRow[] {
  const items = Array.isArray(payload.d) ? payload.d : [];
  const rows: SearchMetricRow[] = [];

  for (const item of items) {
    const date = parseBingDate(item.Date);
    if (!date) continue;

    const rawUrl = (item.Url ?? item.Page ?? item.Query ?? "").trim();
    if (!rawUrl) continue;
    let pageUrl = rawUrl;
    try {
      pageUrl = new URL(rawUrl, fallbackSiteUrl).href;
    } catch {
      pageUrl = rawUrl;
    }

    const clicks = Math.max(0, Math.round(Number(item.Clicks ?? 0)));
    const impressions = Math.max(0, Math.round(Number(item.Impressions ?? 0)));
    const ctr = impressions > 0 ? Number((clicks / impressions).toFixed(4)) : 0;

    rows.push({
      property_id: propertyId,
      source: "bing",
      date,
      page_url: pageUrl,
      query: "",
      clicks,
      impressions,
      ctr,
      position: normalizePosition(item),
    });
  }

  return rows;
}

export function parseBingQueryStats(
  payload: BingApiResponse,
  propertyId: number,
  siteUrl: string,
): SearchMetricRow[] {
  const items = Array.isArray(payload.d) ? payload.d : [];
  const rows: SearchMetricRow[] = [];
  let normalizedSite = siteUrl;
  try {
    normalizedSite = new URL(siteUrl).href;
  } catch {
    normalizedSite = siteUrl;
  }

  for (const item of items) {
    const date = parseBingDate(item.Date);
    const query = (item.Query ?? "").trim();
    if (!date || !query) continue;

    const clicks = Math.max(0, Math.round(Number(item.Clicks ?? 0)));
    const impressions = Math.max(0, Math.round(Number(item.Impressions ?? 0)));
    const ctr = impressions > 0 ? Number((clicks / impressions).toFixed(4)) : 0;

    rows.push({
      property_id: propertyId,
      source: "bing",
      date,
      page_url: normalizedSite,
      query,
      clicks,
      impressions,
      ctr,
      position: normalizePosition(item),
    });
  }

  return rows;
}

async function fetchBingEndpoint(
  endpoint: "GetPageStats" | "GetQueryStats",
  config: BingConnectorConfig,
  fetcher: WorkerFetch,
): Promise<BingApiResponse> {
  const params = new URLSearchParams({
    siteUrl: config.siteUrl,
    apikey: config.apiKey,
  });
  const url = `${BING_API_BASE}/${endpoint}?${params.toString()}`;
  const response = await fetcher(url, {
    method: "GET",
    headers: { accept: "application/json" },
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Bing ${endpoint} failed (${response.status}): ${errText.slice(0, 200)}`,
    );
  }
  return (await response.json()) as BingApiResponse;
}

export async function fetchBingMetrics(
  config: BingConnectorConfig,
  propertyId: number,
  options: BingSyncOptions = {},
): Promise<{
  rows: SearchMetricRow[];
  pageRowsCount: number;
  queryRowsCount: number;
}> {
  const fetcher = options.fetcher ?? fetch;
  const [pagePayload, queryPayload] = await Promise.all([
    fetchBingEndpoint("GetPageStats", config, fetcher),
    fetchBingEndpoint("GetQueryStats", config, fetcher),
  ]);

  const pageRows = parseBingPageStats(pagePayload, propertyId, config.siteUrl);
  const queryRows = parseBingQueryStats(queryPayload, propertyId, config.siteUrl);

  return {
    rows: [...pageRows, ...queryRows],
    pageRowsCount: pageRows.length,
    queryRowsCount: queryRows.length,
  };
}
