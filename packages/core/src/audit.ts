import { buildAuditContext } from "./context.js";
import { fetchSiteBundle, type FetchSiteOptions } from "./fetch.js";
import { buildFixKit, type FixKit } from "./fix-kit.js";
import { scoreGeo, type GeoReport } from "./geo.js";
import { buildIntelligence, type AuditIntelligence } from "./intelligence.js";
import {
  analyzeStaticRenderGap,
  type StaticRenderGapReport,
} from "./render-gap.js";
import { scoreSeo, type SeoReport } from "./seo.js";
import {
  gradeForScore,
  roundOne,
  type AuditGrade,
  type RequestedPurpose,
  type SiteFetch,
} from "./types.js";
import { assertPublicUrl } from "./url.js";

export const AUDIT_REPORT_VERSION = "citedock-audit-v1" as const;

export interface AuditUrlOptions extends FetchSiteOptions {
  /** Override automatic page-purpose classification (defaults to "auto"). */
  purpose?: RequestedPurpose;
  /** Override current timestamp for deterministic freshness scoring in tests. */
  now?: Date;
}

export interface AuditReport {
  version: typeof AUDIT_REPORT_VERSION;
  url: string;
  finalUrl: string;
  host: string;
  auditedAt: string;
  analysis: "deterministic";
  tokenUsage: 0;
  fetch: {
    ok: boolean;
    status: number | null;
    redirectChain: string[];
    error: string | null;
  };
  overallScore: number;
  overallGrade: AuditGrade;
  geo: GeoReport;
  seo: SeoReport;
  intelligence: AuditIntelligence;
  fixKit: FixKit;
  renderRisk: StaticRenderGapReport;
}

/**
 * Pure deterministic audit composition from an already-fetched `SiteFetch` bundle.
 * Useful for unit testing, offline HTML evaluation, and multi-page crawl reuse.
 */
export function auditFromFetch(
  url: URL,
  site: SiteFetch,
  options: { purpose?: RequestedPurpose; now?: Date } = {},
): AuditReport {
  const now = options.now ?? new Date();
  const ctx = buildAuditContext(url, site, options.purpose ?? "auto");
  const geo = scoreGeo(ctx);
  const seo = scoreSeo(ctx);
  const intelligence = buildIntelligence(ctx, { now });
  const fixKit = buildFixKit(ctx, intelligence);
  const renderRisk = analyzeStaticRenderGap(site.html ?? "", site.finalUrl);

  const overallScore = roundOne((geo.score + seo.score) / 2);
  const finalUrlObj = new URL(site.finalUrl);

  return {
    version: AUDIT_REPORT_VERSION,
    url: url.href,
    finalUrl: site.finalUrl,
    host: finalUrlObj.hostname.toLowerCase(),
    auditedAt: now.toISOString(),
    analysis: "deterministic",
    tokenUsage: 0,
    fetch: {
      ok: site.ok,
      status: site.status,
      redirectChain: site.redirectChain,
      error: site.error,
    },
    overallScore,
    overallGrade: gradeForScore(overallScore),
    geo,
    seo,
    intelligence,
    fixKit,
    renderRisk,
  };
}

/**
 * Runs a full deterministic ($0 LLM) SEO + GEO + 2027 AI readiness audit for a public URL.
 * Works identically in Node.js 22 and Cloudflare Workers.
 */
export async function auditUrl(
  input: string | URL,
  options: AuditUrlOptions = {},
): Promise<AuditReport> {
  const targetUrl = assertPublicUrl(input);
  const site = await fetchSiteBundle(targetUrl, {
    fetcher: options.fetcher,
    timeoutMs: options.timeoutMs,
    maxRedirects: options.maxRedirects,
    userAgent: options.userAgent,
    probeLlmsFull: options.probeLlmsFull,
  });

  return auditFromFetch(targetUrl, site, {
    purpose: options.purpose,
    now: options.now,
  });
}
