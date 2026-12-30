import type { FetchLike } from "./types.js";
import { SsrfBlockedError, validatePublicUrl } from "./url.js";

export const PSI_API_ENDPOINT =
  "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
export const PSI_CACHE_TTL_MS = 30 * 60 * 1000;
export const PSI_DEFAULT_TIMEOUT_MS = 35_000;
const PSI_CACHE_MAX_ENTRIES = 200;

export type PsiStrategy = "mobile" | "desktop";
export type CwvMetricRating = "good" | "needs_improvement" | "poor" | "unknown";
export type CruxOverallCategory = "FAST" | "AVERAGE" | "SLOW";

export interface PsiLabMetric {
  value: number | null;
  rating: CwvMetricRating;
}

export interface PsiLabMetrics {
  lcpMs: PsiLabMetric;
  fcpMs: PsiLabMetric;
  cls: PsiLabMetric;
  tbtMs: PsiLabMetric;
  speedIndexMs: PsiLabMetric;
  ttfbMs: PsiLabMetric;
}

export interface PsiFieldCrux {
  available: boolean;
  scope: "url" | "origin" | "none";
  overallCategory: CruxOverallCategory | null;
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
  lcpRating: CwvMetricRating;
  inpRating: CwvMetricRating;
  clsRating: CwvMetricRating;
}

export interface PsiOpportunity {
  id: string;
  title: string;
  displayValue: string | null;
  savingsMs: number | null;
  savingsBytes: number | null;
}

export interface PageSpeedCwvReport {
  url: string;
  strategy: PsiStrategy;
  fetchedAt: string;
  cached: boolean;
  source: "google_psi" | "unavailable";
  apiKeyConfigured: boolean;
  unavailableReason?: string;
  scores: {
    performance: number | null;
    accessibility: number | null;
    bestPractices: number | null;
    seo: number | null;
  };
  labMetrics: PsiLabMetrics;
  fieldCrux: PsiFieldCrux;
  opportunities: PsiOpportunity[];
}

export class PsiUrlBlockedError extends SsrfBlockedError {
  constructor(
    input = "",
    message = "Target URL is invalid or points to a blocked private/internal host",
  ) {
    super(input, message);
    this.name = "PsiUrlBlockedError";
  }
}

export interface FetchPageSpeedOptions {
  force?: boolean;
  timeoutMs?: number;
  apiKey?: string;
  fetcher?: FetchLike;
  /** Optional DNS pre-check hook (e.g. `resolvePublicHost` from `@citedock/core/node`). */
  resolveHost?: (hostname: string) => Promise<unknown>;
  now?: () => number;
}

interface CacheEntry {
  report: PageSpeedCwvReport;
  expiresAt: number;
}

const psiCache = new Map<string, CacheEntry>();

export function clearPsiCache(): void {
  psiCache.clear();
}

function readEnvApiKey(): string {
  if (typeof globalThis === "object" && "process" in globalThis) {
    const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } })
      .process;
    return proc?.env?.GOOGLE_PAGESPEED_API_KEY?.trim() ?? "";
  }
  return "";
}

function rateThreshold(
  value: number | null,
  goodMax: number,
  poorMin: number,
): CwvMetricRating {
  if (value === null || !Number.isFinite(value)) return "unknown";
  if (value <= goodMax) return "good";
  if (value <= poorMin) return "needs_improvement";
  return "poor";
}

function mapCruxCategoryToRating(category: unknown): CwvMetricRating {
  if (category === "FAST") return "good";
  if (category === "AVERAGE") return "needs_improvement";
  if (category === "SLOW") return "poor";
  return "unknown";
}

function emptyLabMetrics(): PsiLabMetrics {
  return {
    lcpMs: { value: null, rating: "unknown" },
    fcpMs: { value: null, rating: "unknown" },
    cls: { value: null, rating: "unknown" },
    tbtMs: { value: null, rating: "unknown" },
    speedIndexMs: { value: null, rating: "unknown" },
    ttfbMs: { value: null, rating: "unknown" },
  };
}

function emptyFieldCrux(): PsiFieldCrux {
  return {
    available: false,
    scope: "none",
    overallCategory: null,
    lcpMs: null,
    inpMs: null,
    cls: null,
    lcpRating: "unknown",
    inpRating: "unknown",
    clsRating: "unknown",
  };
}

function unavailableReport(
  url: string,
  strategy: PsiStrategy,
  apiKeyConfigured: boolean,
  reason: string,
  nowMs: number,
): PageSpeedCwvReport {
  return {
    url,
    strategy,
    fetchedAt: new Date(nowMs).toISOString(),
    cached: false,
    source: "unavailable",
    apiKeyConfigured,
    unavailableReason: reason,
    scores: {
      performance: null,
      accessibility: null,
      bestPractices: null,
      seo: null,
    },
    labMetrics: emptyLabMetrics(),
    fieldCrux: emptyFieldCrux(),
    opportunities: [],
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function categoryScore(
  categories: Record<string, unknown> | null,
  key: string,
): number | null {
  const cat = asRecord(categories?.[key]);
  const raw = asFiniteNumber(cat?.score);
  if (raw === null) return null;
  return Math.max(0, Math.min(100, Math.round(raw * 100)));
}

function auditNumericValue(
  audits: Record<string, unknown> | null,
  id: string,
): number | null {
  const audit = asRecord(audits?.[id]);
  return asFiniteNumber(audit?.numericValue);
}

function roundMs(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}

function roundCls(value: number | null): number | null {
  return value === null ? null : Math.round(value * 1000) / 1000;
}

function parseCruxSection(
  rawSection: unknown,
  scope: "url" | "origin",
): PsiFieldCrux | null {
  const section = asRecord(rawSection);
  const metrics = asRecord(section?.metrics);
  if (!metrics) return null;

  const lcpObj = asRecord(metrics.LARGEST_CONTENTFUL_PAINT_MS);
  const inpObj = asRecord(metrics.INTERACTION_TO_NEXT_PAINT);
  const clsObj = asRecord(metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE);

  const lcpMs = roundMs(asFiniteNumber(lcpObj?.percentile));
  const inpMs = roundMs(asFiniteNumber(inpObj?.percentile));
  const rawCls = asFiniteNumber(clsObj?.percentile);
  const cls = rawCls === null ? null : Math.round(rawCls) / 100;

  if (lcpMs === null && inpMs === null && cls === null) return null;

  const rawOverall = section?.overall_category;
  const overallCategory: CruxOverallCategory | null =
    rawOverall === "FAST" || rawOverall === "AVERAGE" || rawOverall === "SLOW"
      ? rawOverall
      : null;

  const lcpRating =
    mapCruxCategoryToRating(lcpObj?.category) !== "unknown"
      ? mapCruxCategoryToRating(lcpObj?.category)
      : rateThreshold(lcpMs, 2500, 4000);
  const inpRating =
    mapCruxCategoryToRating(inpObj?.category) !== "unknown"
      ? mapCruxCategoryToRating(inpObj?.category)
      : rateThreshold(inpMs, 200, 500);
  const clsRating =
    mapCruxCategoryToRating(clsObj?.category) !== "unknown"
      ? mapCruxCategoryToRating(clsObj?.category)
      : rateThreshold(cls, 0.1, 0.25);

  return {
    available: true,
    scope,
    overallCategory,
    lcpMs,
    inpMs,
    cls,
    lcpRating,
    inpRating,
    clsRating,
  };
}

function parseOpportunities(
  audits: Record<string, unknown> | null,
): PsiOpportunity[] {
  if (!audits) return [];
  const items: (PsiOpportunity & { score: number })[] = [];

  for (const [id, rawAudit] of Object.entries(audits)) {
    const audit = asRecord(rawAudit);
    if (!audit) continue;
    const title = typeof audit.title === "string" ? audit.title.trim() : "";
    if (!title) continue;
    const score = asFiniteNumber(audit.score);
    if (score !== null && score >= 0.9) continue;

    const details = asRecord(audit.details);
    const metricSavings = asRecord(audit.metricSavings);

    let savingsMs = roundMs(asFiniteNumber(details?.overallSavingsMs));
    if (savingsMs === null && metricSavings) {
      const best = Math.max(
        asFiniteNumber(metricSavings.LCP) ?? 0,
        asFiniteNumber(metricSavings.FCP) ?? 0,
        asFiniteNumber(metricSavings.TBT) ?? 0,
      );
      if (best > 0) savingsMs = Math.round(best);
    }

    const savingsBytes = roundMs(asFiniteNumber(details?.overallSavingsBytes));
    const isOpportunityType = details?.type === "opportunity";
    const hasSavings =
      (savingsMs !== null && savingsMs > 0) ||
      (savingsBytes !== null && savingsBytes > 0);

    if (!isOpportunityType && !hasSavings) continue;
    if (!hasSavings && score === null) continue;

    items.push({
      id,
      title,
      displayValue:
        typeof audit.displayValue === "string" && audit.displayValue.trim()
          ? audit.displayValue.trim()
          : null,
      savingsMs: savingsMs !== null && savingsMs > 0 ? savingsMs : null,
      savingsBytes:
        savingsBytes !== null && savingsBytes > 0 ? savingsBytes : null,
      score: score ?? 0.5,
    });
  }

  return items
    .sort(
      (a, b) =>
        (b.savingsMs ?? 0) - (a.savingsMs ?? 0) ||
        (b.savingsBytes ?? 0) - (a.savingsBytes ?? 0) ||
        a.score - b.score ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 5)
    .map(({ score: _score, ...opportunity }) => {
      void _score;
      return opportunity;
    });
}

/** Pure Google PageSpeed Insights v5 + CrUX Field vs Lab response parser. */
export function parsePsiPayload(
  payload: unknown,
  url: string,
  strategy: PsiStrategy,
  apiKeyConfigured: boolean,
  nowMs: number = Date.now(),
): PageSpeedCwvReport {
  const root = asRecord(payload);
  const lighthouse = asRecord(root?.lighthouseResult);
  if (!lighthouse) {
    return unavailableReport(
      url,
      strategy,
      apiKeyConfigured,
      "Google PageSpeed Insights returned an incomplete Lighthouse payload.",
      nowMs,
    );
  }

  const categories = asRecord(lighthouse.categories);
  const audits = asRecord(lighthouse.audits);

  const lcpMs = roundMs(auditNumericValue(audits, "largest-contentful-paint"));
  const fcpMs = roundMs(auditNumericValue(audits, "first-contentful-paint"));
  const cls = roundCls(auditNumericValue(audits, "cumulative-layout-shift"));
  const tbtMs = roundMs(auditNumericValue(audits, "total-blocking-time"));
  const speedIndexMs = roundMs(auditNumericValue(audits, "speed-index"));
  const ttfbMs = roundMs(auditNumericValue(audits, "server-response-time"));

  const labMetrics: PsiLabMetrics = {
    lcpMs: { value: lcpMs, rating: rateThreshold(lcpMs, 2500, 4000) },
    fcpMs: { value: fcpMs, rating: rateThreshold(fcpMs, 1800, 3000) },
    cls: { value: cls, rating: rateThreshold(cls, 0.1, 0.25) },
    tbtMs: { value: tbtMs, rating: rateThreshold(tbtMs, 200, 600) },
    speedIndexMs: {
      value: speedIndexMs,
      rating: rateThreshold(speedIndexMs, 3400, 5800),
    },
    ttfbMs: { value: ttfbMs, rating: rateThreshold(ttfbMs, 800, 1800) },
  };

  const fieldCrux =
    parseCruxSection(root?.loadingExperience, "url") ??
    parseCruxSection(root?.originLoadingExperience, "origin") ??
    emptyFieldCrux();

  const fetchTimeRaw =
    typeof lighthouse.fetchTime === "string" &&
    !Number.isNaN(Date.parse(lighthouse.fetchTime))
      ? lighthouse.fetchTime
      : new Date(nowMs).toISOString();

  return {
    url,
    strategy,
    fetchedAt: fetchTimeRaw,
    cached: false,
    source: "google_psi",
    apiKeyConfigured,
    scores: {
      performance: categoryScore(categories, "performance"),
      accessibility: categoryScore(categories, "accessibility"),
      bestPractices: categoryScore(categories, "best-practices"),
      seo: categoryScore(categories, "seo"),
    },
    labMetrics,
    fieldCrux,
    opportunities: parseOpportunities(audits),
  };
}

function setCacheEntry(key: string, report: PageSpeedCwvReport, nowMs: number) {
  if (psiCache.size >= PSI_CACHE_MAX_ENTRIES) {
    const oldestKey = psiCache.keys().next().value;
    if (oldestKey !== undefined) psiCache.delete(oldestKey);
  }
  psiCache.set(key, { report, expiresAt: nowMs + PSI_CACHE_TTL_MS });
}

function sanitizeErrorText(text: string, apiKey: string): string {
  const cleaned = apiKey ? text.split(apiKey).join("[REDACTED]") : text;
  return cleaned.replace(/\s+/g, " ").trim().slice(0, 180);
}

/**
 * Fetches Google PageSpeed Insights v5 + CrUX Field vs Lab Core Web Vitals with
 * SSRF validation, 30m in-memory caching, and graceful `source: "unavailable"` fallback.
 */
export async function fetchPageSpeedCwv(
  rawUrl: string | URL,
  strategy: PsiStrategy = "mobile",
  options?: FetchPageSpeedOptions,
): Promise<PageSpeedCwvReport> {
  const rawString = rawUrl instanceof URL ? rawUrl.href : rawUrl;
  const validUrl = validatePublicUrl(rawUrl);
  if (validUrl === null) {
    throw new PsiUrlBlockedError(rawString);
  }

  const nowMs = (options?.now ?? Date.now)();
  const apiKey = (options?.apiKey ?? readEnvApiKey()).trim();
  const apiKeyConfigured = apiKey.length > 0;

  if (options?.resolveHost) {
    try {
      await options.resolveHost(validUrl.hostname);
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        throw new PsiUrlBlockedError(rawString, err.message);
      }
      return unavailableReport(
        validUrl.href,
        strategy,
        apiKeyConfigured,
        "Unable to resolve target domain via public DNS before running PageSpeed Insights.",
        nowMs,
      );
    }
  }

  const cacheKey = `${validUrl.href}|${strategy}`;
  if (!options?.force) {
    const existing = psiCache.get(cacheKey);
    if (existing && existing.expiresAt > nowMs) {
      return { ...existing.report, cached: true };
    }
    if (existing) psiCache.delete(cacheKey);
  }

  const params = new URLSearchParams();
  params.set("url", validUrl.href);
  params.set("strategy", strategy);
  params.append("category", "performance");
  params.append("category", "accessibility");
  params.append("category", "best-practices");
  params.append("category", "seo");
  if (apiKeyConfigured) {
    params.set("key", apiKey);
  }

  const endpoint = `${PSI_API_ENDPOINT}?${params.toString()}`;
  const fetcher: FetchLike = options?.fetcher ?? globalThis.fetch;
  const timeoutMs = options?.timeoutMs ?? PSI_DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetcher(endpoint, {
      method: "GET",
      headers: { accept: "application/json" },
      signal: controller.signal,
    });

    if (response.status === 429) {
      return unavailableReport(
        validUrl.href,
        strategy,
        apiKeyConfigured,
        apiKeyConfigured
          ? "Google PageSpeed Insights quota limit reached (HTTP 429). Please retry shortly."
          : "Google PageSpeed Insights public rate limit reached (HTTP 429). Retry shortly or configure GOOGLE_PAGESPEED_API_KEY.",
        nowMs,
      );
    }

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const errJson = asRecord(await response.json());
        const errObj = asRecord(errJson?.error);
        if (typeof errObj?.message === "string" && errObj.message.trim()) {
          detail = `HTTP ${response.status}: ${sanitizeErrorText(errObj.message, apiKey)}`;
        }
      } catch {
        // Ignore non-JSON error body
      }
      return unavailableReport(
        validUrl.href,
        strategy,
        apiKeyConfigured,
        `Google PageSpeed Insights could not analyze this URL (${detail}).`,
        nowMs,
      );
    }

    const json: unknown = await response.json();
    const report = parsePsiPayload(
      json,
      validUrl.href,
      strategy,
      apiKeyConfigured,
      nowMs,
    );
    if (report.source === "google_psi") {
      setCacheEntry(cacheKey, report, nowMs);
    }
    return report;
  } catch (err) {
    const isAbort =
      (err instanceof Error && err.name === "AbortError") ||
      controller.signal.aborted;
    if (isAbort) {
      return unavailableReport(
        validUrl.href,
        strategy,
        apiKeyConfigured,
        `Google PageSpeed Insights timed out after ${Math.round(timeoutMs / 1000)}s.`,
        nowMs,
      );
    }
    return unavailableReport(
      validUrl.href,
      strategy,
      apiKeyConfigured,
      "Unable to reach Google PageSpeed Insights API (network unavailable).",
      nowMs,
    );
  } finally {
    clearTimeout(timer);
  }
}
