import {
  PsiUrlBlockedError,
  SsrfBlockedError,
  auditSite,
  auditUrl,
  compareUrls,
  fetchPageSpeedCwv,
  isRequestedPurpose,
  type PsiStrategy,
  type RequestedPurpose,
  type RobotsPolicyPreset,
} from "@citedock/core";
import { isAuthRequired, verifyBearerAuth } from "./auth.js";
import { runAllConnectorSyncs } from "./connectors/sync.js";
import {
  ensureProperty,
  getConnectorConfigStatus,
  hasLiveD1Data,
  insertPageAudit,
  queryAiCrawlerActivity,
  queryGeoFunnel,
  queryInsights,
  queryOverview,
  querySyncStatus,
} from "./db.js";
import { buildWorkerLlmsFullTxt, buildWorkerLlmsTxt } from "./llms-docs.js";
import { handleMcpRequest } from "./mcp-http.js";
import type { Env, SyncSource, WorkerFetch } from "./types.js";
import { renderDashboardHtml } from "./ui.js";

const SERVICE_VERSION = "0.1.0";

export interface WorkerRuntimeOptions {
  fetcher?: WorkerFetch;
  now?: Date;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}

function textResponse(body: string, contentType: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": contentType,
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "SAMEORIGIN",
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new Error("Invalid JSON request body.");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Request body must be a JSON object.");
  }
  return raw as Record<string, unknown>;
}

function parseIntParam(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

function isInvalidUrlOrSsrfError(err: unknown): boolean {
  if (err instanceof SsrfBlockedError || err instanceof PsiUrlBlockedError) {
    return true;
  }
  if (err instanceof Error && /blocked|invalid url|http\/https|private/i.test(err.message)) {
    return true;
  }
  return false;
}

export async function handleRequest(
  request: Request,
  env: Env,
  options: WorkerRuntimeOptions = {},
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  // 1. Public Editorial Dashboard UI & Favicon
  if (path === "/" && method === "GET") {
    const appUrl = env.APP_URL?.trim() || url.origin;
    return textResponse(
      renderDashboardHtml({
        appUrl,
        authRequired: isAuthRequired(env),
      }),
      "text/html; charset=utf-8",
    );
  }
  if (path === "/favicon.svg" && method === "GET") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="7.5" fill="#0F172A"/><path d="M22 8.5 H11.5 A3 3 0 0 0 8.5 11.5 V20.5 A3 3 0 0 0 11.5 23.5 H22" fill="none" stroke="#F8FAFC" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="13.5" y="12.5" width="7.5" height="2.6" rx="1.3" fill="#3B82F6"/><rect x="13.5" y="16.9" width="10.5" height="2.6" rx="1.3" fill="#14B8A6"/></svg>`;
    return new Response(svg, {
      status: 200,
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=86400",
        "x-content-type-options": "nosniff",
      },
    });
  }
  if (path === "/favicon.ico" && method === "GET") {
    return new Response(null, {
      status: 204,
      headers: {
        "cache-control": "public, max-age=86400",
      },
    });
  }

  // 2. Machine-readable discovery docs
  if (path === "/llms.txt" && method === "GET") {
    return textResponse(
      buildWorkerLlmsTxt(request, env),
      "text/plain; charset=utf-8",
    );
  }
  if (path === "/llms-full.txt" && method === "GET") {
    return textResponse(
      buildWorkerLlmsFullTxt(request, env),
      "text/plain; charset=utf-8",
    );
  }

  // 3. Public Health Check
  if (path === "/api/health" && method === "GET") {
    const demoFlag = (env.DEMO_MODE ?? "true").trim().toLowerCase();
    const demoAllowed = demoFlag !== "false" && demoFlag !== "0";
    const liveData = await hasLiveD1Data(env.DB, {
      requireTelemetry: demoAllowed,
    });
    const mode =
      liveData && demoFlag !== "force"
        ? "live"
        : demoAllowed
          ? "demo"
          : "live";

    return jsonResponse({
      ok: true,
      service: "citedock-cloudflare",
      version: SERVICE_VERSION,
      mode,
      demoMode: mode === "demo",
      authRequired: isAuthRequired(env),
      d1Bound: Boolean(env.DB),
      connectors: getConnectorConfigStatus(env, liveData),
      timestamp: (options.now ?? new Date()).toISOString(),
    });
  }

  // 4. Remote Streamable HTTP MCP Endpoint
  if (path === "/mcp") {
    return handleMcpRequest(request, env, options);
  }

  // 5. Protected API Endpoints (enforced whenever AUTH_TOKEN secret is set)
  if (path.startsWith("/api/")) {
    const authorized = await verifyBearerAuth(request, env);
    if (!authorized) {
      return jsonResponse(
        {
          error:
            "Unauthorized: provide Authorization: Bearer <AUTH_TOKEN> header.",
        },
        401,
      );
    }

    const days = parseIntParam(url.searchParams.get("days"), 28, 1, 365);
    const limit = parseIntParam(url.searchParams.get("limit"), 50, 1, 200);
    const requestedMode = url.searchParams.get("mode");

    if (path === "/api/overview" && method === "GET") {
      const overview = await queryOverview(env, {
        days,
        requestedMode,
        now: options.now,
      });
      return jsonResponse(overview);
    }

    if (path === "/api/funnel" && method === "GET") {
      const funnel = await queryGeoFunnel(env, {
        days,
        limit,
        requestedMode,
        now: options.now,
      });
      return jsonResponse(funnel);
    }

    if (path === "/api/insights" && method === "GET") {
      const insights = await queryInsights(env, {
        days,
        requestedMode,
        now: options.now,
      });
      return jsonResponse(insights);
    }

    if (path === "/api/crawlers" && method === "GET") {
      const crawlers = await queryAiCrawlerActivity(env, {
        days,
        requestedMode,
        now: options.now,
      });
      return jsonResponse(crawlers);
    }

    if (path === "/api/sync-status" && method === "GET") {
      const status = await querySyncStatus(env, {
        limit: parseIntParam(url.searchParams.get("limit"), 20, 1, 50),
        now: options.now,
      });
      return jsonResponse(status);
    }

    if (path === "/api/sync" && method === "POST") {
      let body: Record<string, unknown> = {};
      try {
        body = await readJsonBody(request);
      } catch {
        body = {};
      }
      const mode = body.mode === "backfill" ? "backfill" : "incremental";
      const validSources: SyncSource[] = ["gsc", "bing", "cf-bots", "audit"];
      const sources = Array.isArray(body.sources)
        ? body.sources.filter((s): s is SyncSource =>
            validSources.includes(s as SyncSource),
          )
        : undefined;

      const report = await runAllConnectorSyncs(env, {
        mode,
        sources,
        fetcher: options.fetcher,
        now: options.now,
      });
      return jsonResponse(report, report.ok ? 200 : 207);
    }

    if (path === "/api/audit" && method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Invalid request." },
          400,
        );
      }

      const targetUrl = typeof body.url === "string" ? body.url.trim() : "";
      if (!targetUrl) {
        return jsonResponse({ error: "Missing required field: url" }, 400);
      }
      const rawPurpose = typeof body.purpose === "string" ? body.purpose : "auto";
      const purpose: RequestedPurpose = isRequestedPurpose(rawPurpose)
        ? rawPurpose
        : "auto";

      try {
        const report = await auditUrl(targetUrl, {
          purpose,
          fetcher: options.fetcher,
          now: options.now,
        });

        if (body.save !== false && env.DB) {
          try {
            const parsed = new URL(report.finalUrl);
            const prop = await ensureProperty(
              env.DB,
              parsed.hostname,
              parsed.origin,
            );
            await insertPageAudit(env.DB, prop.id, report);
          } catch {
            // Do not fail live audits when local D1 migrations are not initialized
          }
        }

        return jsonResponse(report);
      } catch (err) {
        const status = isInvalidUrlOrSsrfError(err) ? 400 : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : String(err) },
          status,
        );
      }
    }

    if (path === "/api/compare" && method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Invalid request." },
          400,
        );
      }

      const yourUrl = typeof body.yourUrl === "string" ? body.yourUrl.trim() : "";
      const competitorUrl =
        typeof body.competitorUrl === "string" ? body.competitorUrl.trim() : "";
      if (!yourUrl || !competitorUrl) {
        return jsonResponse(
          { error: "Missing required fields: yourUrl and competitorUrl" },
          400,
        );
      }

      try {
        const report = await compareUrls(yourUrl, competitorUrl, {
          fetcher: options.fetcher,
          now: options.now,
        });
        return jsonResponse(report);
      } catch (err) {
        const status = isInvalidUrlOrSsrfError(err) ? 400 : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : String(err) },
          status,
        );
      }
    }

    if (path === "/api/site-audit" && method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Invalid request." },
          400,
        );
      }

      const targetUrl = typeof body.url === "string" ? body.url.trim() : "";
      if (!targetUrl) {
        return jsonResponse({ error: "Missing required field: url" }, 400);
      }
      const maxPages = parseIntParam(
        body.maxPages != null ? String(body.maxPages) : null,
        5,
        1,
        10,
      );

      try {
        const report = await auditSite(targetUrl, {
          maxPages,
          fetcher: options.fetcher,
          now: options.now,
        });
        return jsonResponse(report);
      } catch (err) {
        const status = isInvalidUrlOrSsrfError(err) ? 400 : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : String(err) },
          status,
        );
      }
    }

    if (path === "/api/fix-kit" && method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Invalid request." },
          400,
        );
      }

      const targetUrl = typeof body.url === "string" ? body.url.trim() : "";
      if (!targetUrl) {
        return jsonResponse({ error: "Missing required field: url" }, 400);
      }
      const robotsPreset: RobotsPolicyPreset =
        body.robotsPreset === "allow_all" ? "allow_all" : "search_only";

      try {
        const report = await auditUrl(targetUrl, {
          fetcher: options.fetcher,
          now: options.now,
        });
        return jsonResponse({
          url: report.url,
          finalUrl: report.finalUrl,
          host: report.host,
          detectedPurpose: report.fixKit.detectedPurpose,
          robotsPreset,
          selectedRobotsTxt:
            report.fixKit.artifacts.robotsTxt.presets[robotsPreset].code,
          fixKit: report.fixKit,
        });
      } catch (err) {
        const status = isInvalidUrlOrSsrfError(err) ? 400 : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : String(err) },
          status,
        );
      }
    }

    if (path === "/api/cwv" && method === "POST") {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Invalid request." },
          400,
        );
      }

      const targetUrl = typeof body.url === "string" ? body.url.trim() : "";
      if (!targetUrl) {
        return jsonResponse({ error: "Missing required field: url" }, 400);
      }
      const strategy: PsiStrategy =
        body.strategy === "desktop" ? "desktop" : "mobile";

      try {
        const report = await fetchPageSpeedCwv(targetUrl, strategy, {
          apiKey: env.GOOGLE_PAGESPEED_API_KEY?.trim() || undefined,
          fetcher: options.fetcher,
        });
        return jsonResponse(report);
      } catch (err) {
        const status = isInvalidUrlOrSsrfError(err) ? 400 : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : String(err) },
          status,
        );
      }
    }

    return jsonResponse({ error: `Not found: ${method} ${path}` }, 404);
  }

  return jsonResponse({ error: `Not found: ${method} ${path}` }, 404);
}

export async function handleScheduled(
  _controller: ScheduledController,
  env: Env,
  ctx: ExecutionContext,
): Promise<void> {
  ctx.waitUntil(
    runAllConnectorSyncs(env, { mode: "incremental" }).catch(() => {
      // Errors are recorded in sync_runs; swallow unhandled rejections in cron trigger
    }),
  );
}

const worker: ExportedHandler<Env> = {
  fetch(request, env) {
    return handleRequest(request, env);
  },
  scheduled(controller, env, ctx) {
    return handleScheduled(controller, env, ctx);
  },
};

export default worker;
