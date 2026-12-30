import { auditUrl } from "@citedock/core";
import {
  ensureProperty,
  finishSyncRun,
  insertPageAudit,
  startSyncRun,
  upsertAiCrawlerHits,
  upsertSearchMetrics,
} from "../db.js";
import type { Env, SyncSource, SyncStatus, WorkerFetch } from "../types.js";
import { fetchBingMetrics } from "./bing.js";
import { fetchCfAiBotHits } from "./cf-bots.js";
import { fetchGscMetrics, inferSiteOriginFromProperty } from "./gsc.js";

export interface SyncStepResult {
  source: SyncSource;
  status: SyncStatus;
  rowsWritten: number;
  detail: string;
  error?: string;
}

export interface RunSyncOptions {
  mode?: "incremental" | "backfill";
  sources?: SyncSource[];
  now?: Date;
  fetcher?: WorkerFetch;
  maxAutoAuditPages?: number;
}

export interface RunSyncReport {
  ok: boolean;
  mode: "incremental" | "backfill";
  startedAt: string;
  finishedAt: string;
  propertyDomain: string | null;
  steps: SyncStepResult[];
}

function resolvePrimarySite(env: Env): { domain: string; siteUrl: string } | null {
  const candidates = [
    env.DEFAULT_SITE_URL?.trim(),
    env.GSC_SITE_URL?.trim() ? inferSiteOriginFromProperty(env.GSC_SITE_URL) : "",
    env.BING_SITE_URL?.trim(),
  ].filter(Boolean);

  const first = candidates[0];
  if (!first) return null;

  try {
    const parsed = new URL(first);
    return {
      domain: parsed.hostname.toLowerCase(),
      siteUrl: parsed.origin,
    };
  } catch {
    return null;
  }
}

export async function runAllConnectorSyncs(
  env: Env,
  options: RunSyncOptions = {},
): Promise<RunSyncReport> {
  const mode = options.mode ?? "incremental";
  const now = options.now ?? new Date();
  const startedAt = now.toISOString();
  const requestedSources = new Set<SyncSource>(
    options.sources && options.sources.length > 0
      ? options.sources
      : ["gsc", "bing", "cf-bots", "audit"],
  );

  if (!env.DB) {
    return {
      ok: false,
      mode,
      startedAt,
      finishedAt: new Date().toISOString(),
      propertyDomain: null,
      steps: [
        {
          source: "gsc",
          status: "skipped",
          rowsWritten: 0,
          detail: "D1 binding (DB) is not configured.",
        },
      ],
    };
  }

  const primarySite = resolvePrimarySite(env);
  if (!primarySite) {
    return {
      ok: true,
      mode,
      startedAt,
      finishedAt: new Date().toISOString(),
      propertyDomain: null,
      steps: [
        {
          source: "gsc",
          status: "skipped",
          rowsWritten: 0,
          detail:
            "No connectors configured yet (set GSC_SITE_URL, BING_SITE_URL, or DEFAULT_SITE_URL).",
        },
      ],
    };
  }

  const property = await ensureProperty(
    env.DB,
    primarySite.domain,
    primarySite.siteUrl,
  );
  const steps: SyncStepResult[] = [];
  let hasError = false;

  // 1. Google Search Console
  if (requestedSources.has("gsc")) {
    if (
      env.GSC_CLIENT_EMAIL?.trim() &&
      env.GSC_PRIVATE_KEY?.trim() &&
      env.GSC_SITE_URL?.trim()
    ) {
      const runId = await startSyncRun(env.DB, property.id, "gsc");
      try {
        const result = await fetchGscMetrics(
          {
            clientEmail: env.GSC_CLIENT_EMAIL.trim(),
            privateKeyPem: env.GSC_PRIVATE_KEY,
            siteUrl: env.GSC_SITE_URL.trim(),
          },
          property.id,
          { mode, now, fetcher: options.fetcher },
        );
        const written = await upsertSearchMetrics(env.DB, result.rows);
        await finishSyncRun(env.DB, runId, "ok", written);
        steps.push({
          source: "gsc",
          status: "ok",
          rowsWritten: written,
          detail: `Synced ${written} GSC rows (${result.startDate} to ${result.endDate}).`,
        });
      } catch (err) {
        hasError = true;
        const message = err instanceof Error ? err.message : String(err);
        await finishSyncRun(env.DB, runId, "error", 0, message);
        steps.push({
          source: "gsc",
          status: "error",
          rowsWritten: 0,
          detail: "GSC sync failed.",
          error: message,
        });
      }
    } else {
      steps.push({
        source: "gsc",
        status: "skipped",
        rowsWritten: 0,
        detail: "GSC secrets not configured.",
      });
    }
  }

  // 2. Bing Webmaster Tools
  if (requestedSources.has("bing")) {
    if (env.BING_API_KEY?.trim() && env.BING_SITE_URL?.trim()) {
      const runId = await startSyncRun(env.DB, property.id, "bing");
      try {
        const result = await fetchBingMetrics(
          {
            apiKey: env.BING_API_KEY.trim(),
            siteUrl: env.BING_SITE_URL.trim(),
          },
          property.id,
          { fetcher: options.fetcher },
        );
        const written = await upsertSearchMetrics(env.DB, result.rows);
        await finishSyncRun(env.DB, runId, "ok", written);
        steps.push({
          source: "bing",
          status: "ok",
          rowsWritten: written,
          detail: `Synced ${written} Bing rows (${result.pageRowsCount} page, ${result.queryRowsCount} query).`,
        });
      } catch (err) {
        hasError = true;
        const message = err instanceof Error ? err.message : String(err);
        await finishSyncRun(env.DB, runId, "error", 0, message);
        steps.push({
          source: "bing",
          status: "error",
          rowsWritten: 0,
          detail: "Bing Webmaster sync failed.",
          error: message,
        });
      }
    } else {
      steps.push({
        source: "bing",
        status: "skipped",
        rowsWritten: 0,
        detail: "Bing API credentials not configured.",
      });
    }
  }

  // 3. Cloudflare GraphQL AI Bots
  if (requestedSources.has("cf-bots")) {
    if (env.CF_API_TOKEN?.trim() && env.CF_ZONE_ID?.trim()) {
      const runId = await startSyncRun(env.DB, property.id, "cf-bots");
      try {
        const result = await fetchCfAiBotHits(
          {
            apiToken: env.CF_API_TOKEN.trim(),
            zoneId: env.CF_ZONE_ID.trim(),
            siteOrigin: primarySite.siteUrl,
          },
          property.id,
          {
            days: mode === "backfill" ? 30 : 3,
            now,
            fetcher: options.fetcher,
          },
        );
        const written = await upsertAiCrawlerHits(env.DB, result.rows);
        await finishSyncRun(env.DB, runId, "ok", written);
        steps.push({
          source: "cf-bots",
          status: "ok",
          rowsWritten: written,
          detail: `Synced ${written} AI crawler daily rows (${result.since} to ${result.until}).`,
        });
      } catch (err) {
        hasError = true;
        const message = err instanceof Error ? err.message : String(err);
        await finishSyncRun(env.DB, runId, "error", 0, message);
        steps.push({
          source: "cf-bots",
          status: "error",
          rowsWritten: 0,
          detail: "Cloudflare AI bot sync failed.",
          error: message,
        });
      }
    } else {
      steps.push({
        source: "cf-bots",
        status: "skipped",
        rowsWritten: 0,
        detail: "Cloudflare Zone analytics credentials not configured.",
      });
    }
  }

  // 4. Deterministic Page Audits on top discovered pages (bounded for Workers free tier)
  if (requestedSources.has("audit")) {
    const maxPages = Math.max(1, Math.min(options.maxAutoAuditPages ?? 3, 5));
    const candidateUrls = new Set<string>();

    try {
      const topPagesRes = await env.DB.prepare(
        `SELECT page_url, SUM(requests) AS score
         FROM ai_crawler_hits
         WHERE property_id = ?
         GROUP BY page_url
         ORDER BY score DESC
         LIMIT ?`,
      )
        .bind(property.id, maxPages)
        .all<{ page_url: string }>();

      for (const row of topPagesRes.results ?? []) {
        if (row.page_url) candidateUrls.add(row.page_url);
      }
    } catch {
      // Ignore if table empty
    }

    if (candidateUrls.size === 0 && env.DEFAULT_SITE_URL?.trim()) {
      candidateUrls.add(env.DEFAULT_SITE_URL.trim());
    }

    if (candidateUrls.size > 0) {
      const runId = await startSyncRun(env.DB, property.id, "audit");
      let audited = 0;
      const errors: string[] = [];
      for (const targetUrl of [...candidateUrls].slice(0, maxPages)) {
        try {
          const report = await auditUrl(targetUrl, {
            fetcher: options.fetcher,
            now,
          });
          await insertPageAudit(env.DB, property.id, report);
          audited += 1;
        } catch (err) {
          errors.push(
            `${targetUrl}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
      const status: SyncStatus =
        audited > 0 ? "ok" : errors.length > 0 ? "error" : "skipped";
      if (status === "error") hasError = true;
      await finishSyncRun(
        env.DB,
        runId,
        status,
        audited,
        errors.length > 0 ? errors.join(" | ").slice(0, 400) : null,
      );
      steps.push({
        source: "audit",
        status,
        rowsWritten: audited,
        detail: `Audited ${audited}/${candidateUrls.size} tracked pages.`,
        ...(errors.length > 0 ? { error: errors.join(" | ") } : {}),
      });
    } else {
      steps.push({
        source: "audit",
        status: "skipped",
        rowsWritten: 0,
        detail: "No pages queued for scheduled audit.",
      });
    }
  }

  return {
    ok: !hasError,
    mode,
    startedAt,
    finishedAt: new Date().toISOString(),
    propertyDomain: primarySite.domain,
    steps,
  };
}
