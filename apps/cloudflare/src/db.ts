import type { AuditReport } from "@citedock/core";
import {
  computeAiCrawlerActivity,
  computeGeoFunnel,
  computeInsightsBundle,
  computeOverviewSummary,
  shiftIsoDate,
  type AnalyticsDataset,
} from "./analytics.js";
import { buildDemoDataset, buildDemoSyncRuns } from "./demo.js";
import type {
  AiCrawlerActivitySummary,
  AiCrawlerHitRow,
  ConnectorConfigStatus,
  DataMode,
  Env,
  GeoFunnelRow,
  InsightsBundle,
  OverviewSummary,
  PageAuditRecord,
  PropertyRecord,
  SearchMetricRow,
  SyncRunRecord,
  SyncSource,
  SyncStatus,
} from "./types.js";

const BATCH_CHUNK_SIZE = 50;

export function getConnectorConfigStatus(
  env: Env,
  hasData = false,
): ConnectorConfigStatus {
  const gscConfigured = Boolean(
    env.GSC_CLIENT_EMAIL?.trim() &&
      env.GSC_PRIVATE_KEY?.trim() &&
      env.GSC_SITE_URL?.trim(),
  );
  const bingConfigured = Boolean(
    env.BING_API_KEY?.trim() && env.BING_SITE_URL?.trim(),
  );
  const cfConfigured = Boolean(
    env.CF_API_TOKEN?.trim() && env.CF_ZONE_ID?.trim(),
  );
  const psiConfigured = Boolean(env.GOOGLE_PAGESPEED_API_KEY?.trim());

  return {
    gsc: {
      configured: gscConfigured,
      siteUrl: env.GSC_SITE_URL?.trim() || null,
    },
    bing: {
      configured: bingConfigured,
      siteUrl: env.BING_SITE_URL?.trim() || null,
    },
    cfBots: {
      configured: cfConfigured,
      zoneId: env.CF_ZONE_ID?.trim() || null,
    },
    pagespeed: {
      configured: psiConfigured,
    },
    d1: {
      bound: Boolean(env.DB),
      hasData,
    },
  };
}

export async function ensureProperty(
  db: D1Database,
  domain: string,
  siteUrl: string,
  defaultLang = "en",
): Promise<PropertyRecord> {
  const normalizedDomain = domain.trim().toLowerCase();
  const normalizedUrl = siteUrl.trim();

  await db
    .prepare(
      `INSERT INTO properties (domain, site_url, default_lang)
       VALUES (?, ?, ?)
       ON CONFLICT(domain) DO UPDATE SET site_url = excluded.site_url`,
    )
    .bind(normalizedDomain, normalizedUrl, defaultLang)
    .run();

  const row = await db
    .prepare(
      `SELECT id, domain, site_url, default_lang, created_at
       FROM properties
       WHERE domain = ?`,
    )
    .bind(normalizedDomain)
    .first<PropertyRecord>();

  if (!row) {
    throw new Error(`Failed to resolve property record for ${normalizedDomain}`);
  }
  return row;
}

export async function upsertSearchMetrics(
  db: D1Database,
  rows: readonly SearchMetricRow[],
): Promise<number> {
  if (rows.length === 0) return 0;

  const stmt = db.prepare(
    `INSERT INTO daily_search_metrics
       (property_id, source, date, page_url, query, clicks, impressions, ctr, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(property_id, source, date, page_url, query) DO UPDATE SET
       clicks = excluded.clicks,
       impressions = excluded.impressions,
       ctr = excluded.ctr,
       position = excluded.position`,
  );

  for (let i = 0; i < rows.length; i += BATCH_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + BATCH_CHUNK_SIZE);
    await db.batch(
      chunk.map((r) =>
        stmt.bind(
          r.property_id,
          r.source,
          r.date,
          r.page_url,
          r.query,
          r.clicks,
          r.impressions,
          r.ctr,
          r.position,
        ),
      ),
    );
  }
  return rows.length;
}

export async function upsertAiCrawlerHits(
  db: D1Database,
  rows: readonly AiCrawlerHitRow[],
): Promise<number> {
  if (rows.length === 0) return 0;

  const stmt = db.prepare(
    `INSERT INTO ai_crawler_hits
       (property_id, date, page_url, bot_name, bot_category, requests, status_2xx, status_4xx_5xx)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(property_id, date, page_url, bot_name) DO UPDATE SET
       bot_category = excluded.bot_category,
       requests = excluded.requests,
       status_2xx = excluded.status_2xx,
       status_4xx_5xx = excluded.status_4xx_5xx`,
  );

  for (let i = 0; i < rows.length; i += BATCH_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + BATCH_CHUNK_SIZE);
    await db.batch(
      chunk.map((r) =>
        stmt.bind(
          r.property_id,
          r.date,
          r.page_url,
          r.bot_name,
          r.bot_category,
          r.requests,
          r.status_2xx,
          r.status_4xx_5xx,
        ),
      ),
    );
  }
  return rows.length;
}

export async function insertPageAudit(
  db: D1Database,
  propertyId: number,
  report: AuditReport,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO page_audits
         (property_id, page_url, audited_at, geo_score, geo_grade, seo_score, seo_grade, readiness_score, llms_txt_status, ai_search_allowed, result_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      propertyId,
      report.finalUrl,
      report.auditedAt,
      report.geo.score,
      report.geo.grade,
      report.seo.score,
      report.seo.grade,
      report.intelligence.readinessSummary.score,
      report.intelligence.aiEcosystem.llmsTxt.status,
      report.intelligence.aiEcosystem.summary.searchAllowed,
      JSON.stringify({
        version: report.version,
        finalUrl: report.finalUrl,
        overallScore: report.overallScore,
        overallGrade: report.overallGrade,
        geoScore: report.geo.score,
        seoScore: report.seo.score,
        readinessScore: report.intelligence.readinessSummary.score,
        policyProfile: report.intelligence.aiEcosystem.summary.policyProfile,
        llmsTxtStatus: report.intelligence.aiEcosystem.llmsTxt.status,
      }),
    )
    .run();
}

export async function startSyncRun(
  db: D1Database,
  propertyId: number,
  source: SyncSource,
  startedAt = new Date().toISOString(),
): Promise<number> {
  const result = await db
    .prepare(
      `INSERT INTO sync_runs (property_id, source, started_at, status, rows_written)
       VALUES (?, ?, ?, 'running', 0)`,
    )
    .bind(propertyId, source, startedAt)
    .run();

  const lastId = Number(result.meta?.last_row_id ?? 0);
  if (lastId > 0) return lastId;

  const latest = await db
    .prepare(
      `SELECT id FROM sync_runs WHERE property_id = ? AND source = ? ORDER BY id DESC LIMIT 1`,
    )
    .bind(propertyId, source)
    .first<{ id: number }>();

  return latest?.id ?? 0;
}

export async function finishSyncRun(
  db: D1Database,
  runId: number,
  status: SyncStatus,
  rowsWritten: number,
  error: string | null = null,
  finishedAt = new Date().toISOString(),
): Promise<void> {
  if (runId <= 0) return;
  await db
    .prepare(
      `UPDATE sync_runs
       SET finished_at = ?, status = ?, rows_written = ?, error = ?
       WHERE id = ?`,
    )
    .bind(finishedAt, status, rowsWritten, error, runId)
    .run();
}

export async function hasLiveD1Data(
  db: D1Database | undefined,
  options: { requireTelemetry?: boolean } = {},
): Promise<boolean> {
  if (!db) return false;
  const requireTelemetry = options.requireTelemetry ?? false;
  try {
    const sql = requireTelemetry
      ? `SELECT
           (SELECT COUNT(*) FROM daily_search_metrics) +
           (SELECT COUNT(*) FROM ai_crawler_hits) AS total`
      : `SELECT
           (SELECT COUNT(*) FROM daily_search_metrics) +
           (SELECT COUNT(*) FROM ai_crawler_hits) +
           (SELECT COUNT(*) FROM page_audits) AS total`;
    const row = await db.prepare(sql).first<{ total: number }>();
    return Number(row?.total ?? 0) > 0;
  } catch {
    // Migrations may not be applied yet in local dev
    return false;
  }
}

export async function loadLiveDataset(
  db: D1Database,
  options: { lookbackDays?: number; now?: Date } = {},
): Promise<AnalyticsDataset | null> {
  const now = options.now ?? new Date();
  const lookbackDays = Math.max(60, Math.min(options.lookbackDays ?? 90, 400));

  let property: PropertyRecord | null = null;
  try {
    property = await db
      .prepare(
        `SELECT id, domain, site_url, default_lang, created_at
         FROM properties
         ORDER BY id ASC
         LIMIT 1`,
      )
      .first<PropertyRecord>();
  } catch {
    return null;
  }

  if (!property) return null;

  const todayIso = now.toISOString().slice(0, 10);
  const minDate = shiftIsoDate(todayIso, -lookbackDays);

  const [metricsRes, hitsRes, auditsRes] = await Promise.all([
    db
      .prepare(
        `SELECT property_id, source, date, page_url, query, clicks, impressions, ctr, position
         FROM daily_search_metrics
         WHERE property_id = ? AND date >= ?`,
      )
      .bind(property.id, minDate)
      .all<SearchMetricRow>(),
    db
      .prepare(
        `SELECT property_id, date, page_url, bot_name, bot_category, requests, status_2xx, status_4xx_5xx
         FROM ai_crawler_hits
         WHERE property_id = ? AND date >= ?`,
      )
      .bind(property.id, minDate)
      .all<AiCrawlerHitRow>(),
    db
      .prepare(
        `SELECT id, property_id, page_url, audited_at, geo_score, geo_grade, seo_score, seo_grade, readiness_score, llms_txt_status, ai_search_allowed, result_json
         FROM page_audits
         WHERE property_id = ?
         ORDER BY audited_at DESC`,
      )
      .bind(property.id)
      .all<PageAuditRecord>(),
  ]);

  const searchMetrics = metricsRes.results ?? [];
  const crawlerHits = hitsRes.results ?? [];
  const latestAudits = auditsRes.results ?? [];

  if (
    searchMetrics.length === 0 &&
    crawlerHits.length === 0 &&
    latestAudits.length === 0
  ) {
    return null;
  }

  let maxDate = todayIso;
  let latestSeen = "";
  for (const r of searchMetrics) {
    if (r.date > latestSeen) latestSeen = r.date;
  }
  for (const r of crawlerHits) {
    if (r.date > latestSeen) latestSeen = r.date;
  }
  if (latestSeen) maxDate = latestSeen;

  return {
    mode: "live",
    domain: property.domain,
    siteUrl: property.site_url,
    searchMetrics,
    crawlerHits,
    latestAudits,
    referenceDate: maxDate,
  };
}

export interface ResolveDatasetOptions {
  requestedMode?: string | null;
  days?: number;
  now?: Date;
}

export async function resolveAnalyticsDataset(
  env: Env,
  options: ResolveDatasetOptions = {},
): Promise<{ dataset: AnalyticsDataset; hasLiveData: boolean }> {
  const now = options.now ?? new Date();
  const demoFlag = (env.DEMO_MODE ?? "true").trim().toLowerCase();
  const demoAllowed = demoFlag !== "false" && demoFlag !== "0";
  const forceDemo =
    demoFlag === "force" ||
    (options.requestedMode === "demo" && demoAllowed);

  const lookbackDays = Math.max(60, (options.days ?? 28) + 35);
  const liveDataset =
    env.DB && !forceDemo
      ? await loadLiveDataset(env.DB, { lookbackDays, now })
      : null;

  const hasSyncedTelemetry = Boolean(
    liveDataset &&
      (liveDataset.searchMetrics.length > 0 || liveDataset.crawlerHits.length > 0),
  );

  // In Demo Mode (default local dev), keep rich sample data active until actual
  // search metrics or AI crawler telemetry are synced so ad-hoc Tab 2 URL audits
  // never clobber the GEO Funnel dashboard into an empty 0-click state.
  if (liveDataset && (!demoAllowed || hasSyncedTelemetry)) {
    return { dataset: liveDataset, hasLiveData: true };
  }

  if (demoAllowed) {
    return { dataset: buildDemoDataset(now), hasLiveData: false };
  }

  const fallbackUrl =
    env.DEFAULT_SITE_URL?.trim() ||
    env.GSC_SITE_URL?.trim() ||
    env.BING_SITE_URL?.trim() ||
    "https://example.com";
  let domain = "example.com";
  try {
    domain = fallbackUrl.startsWith("sc-domain:")
      ? fallbackUrl.slice("sc-domain:".length)
      : new URL(fallbackUrl).hostname;
  } catch {
    domain = "example.com";
  }

  return {
    hasLiveData: false,
    dataset: {
      mode: "live",
      domain,
      siteUrl: fallbackUrl,
      searchMetrics: [],
      crawlerHits: [],
      latestAudits: [],
      referenceDate: now.toISOString().slice(0, 10),
    },
  };
}

export async function queryOverview(
  env: Env,
  options: ResolveDatasetOptions = {},
): Promise<OverviewSummary> {
  const { dataset, hasLiveData } = await resolveAnalyticsDataset(env, options);
  const connectors = getConnectorConfigStatus(env, hasLiveData);
  return computeOverviewSummary(dataset, connectors, { days: options.days });
}

export async function queryGeoFunnel(
  env: Env,
  options: ResolveDatasetOptions & { limit?: number } = {},
): Promise<{
  mode: DataMode;
  demoMode: boolean;
  domain: string;
  days: number;
  rows: GeoFunnelRow[];
}> {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const { dataset } = await resolveAnalyticsDataset(env, { ...options, days });
  const rows = computeGeoFunnel(dataset, { days, limit: options.limit });
  return {
    mode: dataset.mode,
    demoMode: dataset.mode === "demo",
    domain: dataset.domain,
    days,
    rows,
  };
}

export async function queryInsights(
  env: Env,
  options: ResolveDatasetOptions = {},
): Promise<InsightsBundle> {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const { dataset } = await resolveAnalyticsDataset(env, { ...options, days });
  return computeInsightsBundle(dataset, { days });
}

export async function queryAiCrawlerActivity(
  env: Env,
  options: ResolveDatasetOptions = {},
): Promise<AiCrawlerActivitySummary> {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const { dataset } = await resolveAnalyticsDataset(env, { ...options, days });
  return computeAiCrawlerActivity(dataset, { days });
}

export async function querySyncStatus(
  env: Env,
  options: { limit?: number; now?: Date } = {},
): Promise<{
  mode: DataMode;
  demoMode: boolean;
  connectors: ConnectorConfigStatus;
  runs: SyncRunRecord[];
}> {
  const limit = Math.max(1, Math.min(options.limit ?? 20, 50));
  const demoFlag = (env.DEMO_MODE ?? "true").trim().toLowerCase();
  const demoAllowed = demoFlag !== "false" && demoFlag !== "0";
  const liveData = await hasLiveD1Data(env.DB, {
    requireTelemetry: demoAllowed,
  });
  const connectors = getConnectorConfigStatus(env, liveData);

  if (env.DB) {
    try {
      const res = await env.DB.prepare(
        `SELECT id, property_id, source, started_at, finished_at, status, rows_written, error
         FROM sync_runs
         ORDER BY started_at DESC
         LIMIT ?`,
      )
        .bind(limit)
        .all<SyncRunRecord>();
      const runs = res.results ?? [];
      if (runs.length > 0 || liveData) {
        return {
          mode: "live",
          demoMode: false,
          connectors,
          runs,
        };
      }
    } catch {
      // Fall through cleanly if migrations are not yet applied locally
    }
  }

  return {
    mode: demoAllowed ? "demo" : "live",
    demoMode: demoAllowed,
    connectors,
    runs: demoAllowed ? buildDemoSyncRuns(options.now) : [],
  };
}
