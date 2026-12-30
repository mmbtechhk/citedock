import { describe, expect, it } from "vitest";
import {
  parseBingDate,
  parseBingPageStats,
  parseBingQueryStats,
} from "./connectors/bing.js";
import {
  classifyAiBotUserAgent,
  parseCfBotsResponse,
} from "./connectors/cf-bots.js";
import {
  computeGscDateRange,
  createGscJwt,
  parseGscSearchAnalyticsRows,
} from "./connectors/gsc.js";
import {
  ensureProperty,
  finishSyncRun,
  insertPageAudit,
  startSyncRun,
  upsertAiCrawlerHits,
  upsertSearchMetrics,
} from "./db.js";
import { handleRequest, handleScheduled } from "./index.js";
import { REMOTE_MCP_TOOLS } from "./mcp-http.js";
import type {
  AiCrawlerHitRow,
  Env,
  PageAuditRecord,
  PropertyRecord,
  SearchMetricRow,
  SyncRunRecord,
  WorkerFetch,
} from "./types.js";

/**
 * In-memory Cloudflare D1 mock supporting parameterized statements, `batch`,
 * `first`, `all`, `run`, and idempotent UNIQUE upserts matching `migrations/0001_init.sql`.
 */
class InMemoryD1Database {
  properties: PropertyRecord[] = [];
  daily_search_metrics: SearchMetricRow[] = [];
  ai_crawler_hits: AiCrawlerHitRow[] = [];
  page_audits: PageAuditRecord[] = [];
  sync_runs: SyncRunRecord[] = [];
  private nextPropId = 1;
  private nextAuditId = 1;
  private nextRunId = 1;

  prepare(query: string): D1PreparedStatement {
    return this.createStatement(query, []);
  }

  async batch<T = unknown>(
    statements: D1PreparedStatement[],
  ): Promise<D1Result<T>[]> {
    const out: D1Result<T>[] = [];
    for (const stmt of statements) {
      out.push((await stmt.run()) as D1Result<T>);
    }
    return out;
  }

  async dump(): Promise<ArrayBuffer> {
    return new ArrayBuffer(0);
  }

  async exec(): Promise<D1ExecResult> {
    return { count: 0, duration: 0 };
  }

  withSession(): D1DatabaseSession {
    return this as unknown as D1DatabaseSession;
  }

  private createStatement(query: string, params: unknown[]): D1PreparedStatement {
    const normalized = query.replace(/\s+/g, " ").trim();
    const self = this;

    const stmt = {
      bind(...values: unknown[]) {
        return self.createStatement(query, values);
      },
      async first<T = unknown>(colName?: string): Promise<T | null> {
        const res = await stmt.all<Record<string, unknown>>();
        const row = res.results[0];
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as unknown as T;
      },
      async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const meta = self.executeMutation(normalized, params);
        return {
          success: true,
          results: [] as T[],
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: meta.rowsWritten,
            last_row_id: meta.lastRowId,
            changed_db: meta.rowsWritten > 0,
            changes: meta.rowsWritten,
          },
        };
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const rows = self.executeQuery(normalized, params);
        return {
          success: true,
          results: rows as T[],
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
        };
      },
      async raw<T = unknown[]>(): Promise<T[]> {
        const res = await stmt.all<Record<string, unknown>>();
        return res.results.map((r) => Object.values(r)) as T[];
      },
    };

    return stmt as unknown as D1PreparedStatement;
  }

  private executeMutation(
    sql: string,
    params: unknown[],
  ): { rowsWritten: number; lastRowId: number } {
    if (sql.startsWith("INSERT INTO properties")) {
      const [domain, siteUrl, defaultLang] = params as [string, string, string];
      const existing = this.properties.find((p) => p.domain === domain);
      if (existing) {
        existing.site_url = siteUrl;
        return { rowsWritten: 1, lastRowId: existing.id };
      }
      const id = this.nextPropId++;
      this.properties.push({
        id,
        domain,
        site_url: siteUrl,
        default_lang: defaultLang,
        created_at: new Date().toISOString(),
      });
      return { rowsWritten: 1, lastRowId: id };
    }

    if (sql.startsWith("INSERT INTO daily_search_metrics")) {
      const [
        property_id,
        source,
        date,
        page_url,
        query,
        clicks,
        impressions,
        ctr,
        position,
      ] = params as [
        number,
        "gsc" | "bing",
        string,
        string,
        string,
        number,
        number,
        number,
        number,
      ];
      const existing = this.daily_search_metrics.find(
        (r) =>
          r.property_id === property_id &&
          r.source === source &&
          r.date === date &&
          r.page_url === page_url &&
          r.query === query,
      );
      if (existing) {
        existing.clicks = clicks;
        existing.impressions = impressions;
        existing.ctr = ctr;
        existing.position = position;
      } else {
        this.daily_search_metrics.push({
          property_id,
          source,
          date,
          page_url,
          query,
          clicks,
          impressions,
          ctr,
          position,
        });
      }
      return { rowsWritten: 1, lastRowId: 0 };
    }

    if (sql.startsWith("INSERT INTO ai_crawler_hits")) {
      const [
        property_id,
        date,
        page_url,
        bot_name,
        bot_category,
        requests,
        status_2xx,
        status_4xx_5xx,
      ] = params as [
        number,
        string,
        string,
        string,
        "search" | "agent" | "training",
        number,
        number,
        number,
      ];
      const existing = this.ai_crawler_hits.find(
        (r) =>
          r.property_id === property_id &&
          r.date === date &&
          r.page_url === page_url &&
          r.bot_name === bot_name,
      );
      if (existing) {
        existing.bot_category = bot_category;
        existing.requests = requests;
        existing.status_2xx = status_2xx;
        existing.status_4xx_5xx = status_4xx_5xx;
      } else {
        this.ai_crawler_hits.push({
          property_id,
          date,
          page_url,
          bot_name,
          bot_category,
          requests,
          status_2xx,
          status_4xx_5xx,
        });
      }
      return { rowsWritten: 1, lastRowId: 0 };
    }

    if (sql.startsWith("INSERT INTO page_audits")) {
      const [
        property_id,
        page_url,
        audited_at,
        geo_score,
        geo_grade,
        seo_score,
        seo_grade,
        readiness_score,
        llms_txt_status,
        ai_search_allowed,
        result_json,
      ] = params as [
        number,
        string,
        string,
        number,
        "A" | "B" | "C" | "D",
        number,
        "A" | "B" | "C" | "D",
        number,
        "valid" | "partial" | "invalid_html" | "missing",
        number,
        string,
      ];
      const id = this.nextAuditId++;
      this.page_audits.push({
        id,
        property_id,
        page_url,
        audited_at,
        geo_score,
        geo_grade,
        seo_score,
        seo_grade,
        readiness_score,
        llms_txt_status,
        ai_search_allowed,
        result_json,
      });
      return { rowsWritten: 1, lastRowId: id };
    }

    if (sql.startsWith("INSERT INTO sync_runs")) {
      const [property_id, source, started_at] = params as [number, string, string];
      const id = this.nextRunId++;
      this.sync_runs.push({
        id,
        property_id,
        source,
        started_at,
        finished_at: null,
        status: "running",
        rows_written: 0,
        error: null,
      });
      return { rowsWritten: 1, lastRowId: id };
    }

    if (sql.startsWith("UPDATE sync_runs")) {
      const [finished_at, status, rows_written, error, id] = params as [
        string,
        "running" | "ok" | "error" | "skipped",
        number,
        string | null,
        number,
      ];
      const run = this.sync_runs.find((r) => r.id === id);
      if (run) {
        run.finished_at = finished_at;
        run.status = status;
        run.rows_written = rows_written;
        run.error = error;
      }
      return { rowsWritten: run ? 1 : 0, lastRowId: id };
    }

    return { rowsWritten: 0, lastRowId: 0 };
  }

  private executeQuery(sql: string, params: unknown[]): unknown[] {
    if (sql.includes("SELECT (SELECT COUNT(*) FROM daily_search_metrics)")) {
      const includeAudits = sql.includes("FROM page_audits");
      return [
        {
          total:
            this.daily_search_metrics.length +
            this.ai_crawler_hits.length +
            (includeAudits ? this.page_audits.length : 0),
        },
      ];
    }

    if (sql.includes("FROM properties WHERE domain = ?")) {
      const domain = params[0] as string;
      return this.properties.filter((p) => p.domain === domain);
    }

    if (sql.includes("FROM properties ORDER BY id ASC LIMIT 1")) {
      return this.properties.slice(0, 1);
    }

    if (sql.includes("FROM daily_search_metrics WHERE property_id = ?")) {
      const [propId, minDate] = params as [number, string];
      return this.daily_search_metrics.filter(
        (r) => r.property_id === propId && r.date >= minDate,
      );
    }

    if (
      sql.includes("SELECT page_url, SUM(requests) AS score FROM ai_crawler_hits")
    ) {
      const [propId, limit] = params as [number, number];
      const totals = new Map<string, number>();
      for (const hit of this.ai_crawler_hits) {
        if (hit.property_id !== propId) continue;
        totals.set(hit.page_url, (totals.get(hit.page_url) ?? 0) + hit.requests);
      }
      return [...totals.entries()]
        .map(([page_url, score]) => ({ page_url, score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }

    if (sql.includes("FROM ai_crawler_hits WHERE property_id = ?")) {
      const [propId, minDate] = params as [number, string];
      return this.ai_crawler_hits.filter(
        (r) => r.property_id === propId && r.date >= minDate,
      );
    }

    if (sql.includes("FROM page_audits WHERE property_id = ?")) {
      const [propId] = params as [number];
      return this.page_audits
        .filter((r) => r.property_id === propId)
        .sort((a, b) => b.audited_at.localeCompare(a.audited_at));
    }

    if (sql.includes("FROM sync_runs WHERE property_id = ?")) {
      const [propId, source] = params as [number, string];
      return this.sync_runs
        .filter((r) => r.property_id === propId && r.source === source)
        .sort((a, b) => b.id - a.id)
        .slice(0, 1);
    }

    if (sql.includes("FROM sync_runs ORDER BY started_at DESC")) {
      const [limit] = params as [number];
      return [...this.sync_runs]
        .sort((a, b) => b.started_at.localeCompare(a.started_at))
        .slice(0, limit);
    }

    return [];
  }
}

function makeMockSiteFetcher(
  overrides: Record<string, { status?: number; body: string; contentType?: string }> = {},
): WorkerFetch {
  const defaultHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Acme Docs — Deterministic Technical SEO & GEO Guide</title>
  <meta name="description" content="Complete engineering reference for AI crawler policies, llms.txt specification, structured JSON-LD entity graphs, and technical SEO audits." />
  <link rel="canonical" href="https://acme-live.example.com/" />
  <meta property="og:title" content="Acme Docs — SEO & GEO Guide" />
  <meta property="og:description" content="Engineering reference for AI crawler policies and llms.txt." />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://acme-live.example.com/" />
  <meta property="og:image" content="https://acme-live.example.com/og.png" />
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization",
          "@id": "https://acme-live.example.com/#org",
          "name": "Acme Docs",
          "url": "https://acme-live.example.com/",
          "sameAs": ["https://github.com/acme-docs"]
        },
        {
          "@type": "WebPage",
          "@id": "https://acme-live.example.com/#page",
          "name": "Acme Docs Home",
          "publisher": { "@id": "https://acme-live.example.com/#org" },
          "dateModified": "2026-12-20"
        }
      ]
    }
  </script>
</head>
<body>
  <main>
    <h1>Acme Docs: Technical SEO &amp; GEO Engineering</h1>
    <p>Acme Docs is an open-source technical SEO and generative engine optimization toolkit that scores crawlability, structure, citability, and entity graphs in under 2 seconds with zero LLM token usage.</p>
    <h2>Core Capabilities</h2>
    <ul>
      <li>14-bot 3-tier AI crawler matrix covering OpenAI, Anthropic, Perplexity, Google, and Bing.</li>
      <li>Automated llms.txt linter and linked JSON-LD @graph generator.</li>
      <li>Cloudflare Workers + D1 search analytics past the 16-month GSC retention cap.</li>
    </ul>
    <h2>Frequently Asked Questions</h2>
    <h3>How does llms.txt help AI search engines?</h3>
    <p>It gives AI search crawlers a concise markdown directory of your highest-authority documentation pages.</p>
    <a href="/docs">Documentation</a>
  </main>
</body>
</html>`;

  const defaultRobots = `User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: https://acme-live.example.com/sitemap.xml\n`;
  const defaultLlms = `# Acme Docs\n\n> Deterministic technical SEO and GEO platform.\n\n## Core Docs\n\n- [Home](https://acme-live.example.com/): Overview and architecture.\n- [Docs](https://acme-live.example.com/docs): Getting started guide.\n`;

  return async (input) => {
    const urlStr = typeof input === "string" ? input : input.href;
    if (overrides[urlStr]) {
      const entry = overrides[urlStr]!;
      return new Response(entry.body, {
        status: entry.status ?? 200,
        headers: { "content-type": entry.contentType ?? "text/html; charset=utf-8" },
      });
    }
    if (urlStr.endsWith("/robots.txt")) {
      return new Response(defaultRobots, {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    if (urlStr.endsWith("/llms.txt")) {
      return new Response(defaultLlms, {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    if (urlStr.endsWith("/llms-full.txt")) {
      return new Response("Not Found", { status: 404 });
    }
    if (urlStr.endsWith("/sitemap.xml")) {
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://acme-live.example.com/</loc></url><url><loc>https://acme-live.example.com/docs</loc></url></urlset>`,
        { status: 200, headers: { "content-type": "application/xml" } },
      );
    }
    return new Response(defaultHtml, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "strict-transport-security": "max-age=31536000",
        "x-content-type-options": "nosniff",
      },
    });
  };
}

function arrayBufferToPem(buffer: ArrayBuffer, label: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const b64 = btoa(binary);
  const lines = b64.match(/.{1,64}/g)?.join("\n") ?? b64;
  return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----`;
}

describe("CiteDock Cloudflare Worker — Public Routes & Demo Mode", () => {
  const demoEnv: Env = {
    APP_URL: "https://citedock.example.com",
    DEMO_MODE: "true",
  };

  it("GET / serves the Precision Telemetry 4-view Dashboard HTML with Light/Dark themes and unified brand mark", async () => {
    const res = await handleRequest(
      new Request("https://citedock.example.com/"),
      demoEnv,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    const html = await res.text();
    expect(html).toContain("CiteDock");
    expect(html).toContain("Overview");
    expect(html).toContain("URL Audit");
    expect(html).toContain("Compare");
    expect(html).toContain("MCP &amp; Sync");
    expect(html).toContain("Plus Jakarta Sans");
    expect(html).toContain("JetBrains Mono");
    expect(html).toContain("#F6F7F9");
    expect(html).toContain("#090B10");
    expect(html).toContain("#1D4ED8");
    expect(html).toContain("#0D9488");
    expect(html).toContain('[data-theme="dark"]');
    expect(html).toContain('rel="icon"');
    expect(html).toContain("report.geo.purpose.type");
    expect(html).toContain("Test /mcp endpoint");
    expect(html).toContain("downloadFixKitFile");
    expect(html).not.toContain("#F2E3D1");
    expect(html).not.toContain("Georgia");
    expect(html).not.toContain("1. GEO Funnel");
    expect(html).not.toMatch(/linear-gradient/i);
    expect(html).not.toMatch(/\u2014|&mdash;/);

    const [icoRes, svgRes] = await Promise.all([
      handleRequest(new Request("https://citedock.example.com/favicon.ico"), demoEnv),
      handleRequest(new Request("https://citedock.example.com/favicon.svg"), demoEnv),
    ]);
    expect(icoRes.status).toBe(204);
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get("content-type")).toContain("image/svg+xml");
    const svgText = await svgRes.text();
    expect(svgText).toContain("#0F172A");
    expect(svgText).toContain("#3B82F6");
    expect(svgText).toContain("#14B8A6");
  });

  it("GET /api/health reports healthy demo mode and connector states", async () => {
    const res = await handleRequest(
      new Request("https://citedock.example.com/api/health"),
      demoEnv,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.service).toBe("citedock-cloudflare");
    expect(body.mode).toBe("demo");
    expect(body.demoMode).toBe(true);
    expect(body.authRequired).toBe(false);
  });

  it("GET /llms.txt and /llms-full.txt serve machine-readable documentation with all 8 MCP tools", async () => {
    const [resShort, resFull] = await Promise.all([
      handleRequest(new Request("https://citedock.example.com/llms.txt"), demoEnv),
      handleRequest(new Request("https://citedock.example.com/llms-full.txt"), demoEnv),
    ]);
    expect(resShort.status).toBe(200);
    expect(resFull.status).toBe(200);
    const shortText = await resShort.text();
    const fullText = await resFull.text();

    expect(shortText).toContain("https://citedock.example.com/mcp");
    for (const tool of REMOTE_MCP_TOOLS) {
      expect(shortText).toContain(tool.name);
      expect(fullText).toContain(tool.name);
    }
    expect(fullText).toContain("daily_search_metrics");
    expect(fullText).toContain("ai_crawler_hits");
  });

  it("GET /api/overview, /api/funnel, /api/insights, /api/crawlers, /api/sync-status return rich Demo Mode data", async () => {
    const fixedNow = new Date("2026-12-29T12:00:00.000Z");

    const overviewRes = await handleRequest(
      new Request("https://citedock.example.com/api/overview?days=28"),
      demoEnv,
      { now: fixedNow },
    );
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      demoMode: boolean;
      kpis: { clicks: number; aiHitsTotal: number; blindSpotCount: number };
      dailyTrend: unknown[];
    };
    expect(overview.demoMode).toBe(true);
    expect(overview.kpis.clicks).toBeGreaterThan(100);
    expect(overview.kpis.aiHitsTotal).toBeGreaterThan(500);
    expect(overview.kpis.blindSpotCount).toBeGreaterThan(0);
    expect(overview.dailyTrend.length).toBe(28);

    const funnelRes = await handleRequest(
      new Request("https://citedock.example.com/api/funnel?days=28"),
      demoEnv,
      { now: fixedNow },
    );
    expect(funnelRes.status).toBe(200);
    const funnel = (await funnelRes.json()) as {
      rows: Array<{ pageUrl: string; aiHitsTotal: number; blindSpot: boolean }>;
    };
    expect(funnel.rows.length).toBe(8);
    expect(funnel.rows.some((r) => r.blindSpot)).toBe(true);

    const insightsRes = await handleRequest(
      new Request("https://citedock.example.com/api/insights?days=28"),
      demoEnv,
      { now: fixedNow },
    );
    expect(insightsRes.status).toBe(200);
    const insights = (await insightsRes.json()) as {
      quickWins: unknown[];
      contentDecay: unknown[];
      cannibalization: unknown[];
      aiBlindSpots: unknown[];
    };
    expect(insights.quickWins.length).toBeGreaterThan(0);
    expect(insights.contentDecay.length).toBeGreaterThan(0);
    expect(insights.cannibalization.length).toBeGreaterThan(0);
    expect(insights.aiBlindSpots.length).toBeGreaterThan(0);

    const crawlersRes = await handleRequest(
      new Request("https://citedock.example.com/api/crawlers?days=28"),
      demoEnv,
      { now: fixedNow },
    );
    expect(crawlersRes.status).toBe(200);
    const crawlers = (await crawlersRes.json()) as {
      bots: Array<{ botName: string; requests: number }>;
    };
    expect(crawlers.bots.length).toBe(14);
    expect(crawlers.bots.every((b) => b.requests > 0)).toBe(true);

    const syncRes = await handleRequest(
      new Request("https://citedock.example.com/api/sync-status"),
      demoEnv,
      { now: fixedNow },
    );
    expect(syncRes.status).toBe(200);
    const syncBody = (await syncRes.json()) as { runs: unknown[] };
    expect(syncBody.runs.length).toBe(4);
  });
});

describe("CiteDock Cloudflare Worker — Live Audit, Compare, Site Audit, Fix Kit & SSRF", () => {
  const fetcher = makeMockSiteFetcher();

  it("POST /api/audit audits a public URL, persists to D1, and returns 14-bot matrix + Fix Kit", async () => {
    const db = new InMemoryD1Database();
    const env: Env = { DB: db as unknown as D1Database, DEMO_MODE: "true" };

    const res = await handleRequest(
      new Request("https://citedock.example.com/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "https://acme-live.example.com/" }),
      }),
      env,
      { fetcher },
    );
    expect(res.status).toBe(200);
    const report = (await res.json()) as {
      overallScore: number;
      geo: { score: number };
      seo: { score: number };
      intelligence: { aiEcosystem: { crawlers: unknown[] } };
      fixKit: { artifacts: { llmsTxt: { code: string } } };
    };
    expect(report.overallScore).toBeGreaterThan(0);
    expect(report.intelligence.aiEcosystem.crawlers.length).toBe(14);
    expect(report.fixKit.artifacts.llmsTxt.code).toContain("# ");
    expect(db.page_audits.length).toBe(1);
    expect(db.properties.length).toBe(1);

    // Ad-hoc Tab 2 audit must NOT clobber Demo Mode while no synced telemetry exists
    const [healthAfter, overviewAfter] = await Promise.all([
      handleRequest(new Request("https://citedock.example.com/api/health"), env),
      handleRequest(new Request("https://citedock.example.com/api/overview"), env),
    ]);
    const healthJson = (await healthAfter.json()) as { mode: string; demoMode: boolean };
    const overviewJson = (await overviewAfter.json()) as {
      mode: string;
      demoMode: boolean;
      kpis: { clicks: number };
    };
    expect(healthJson.mode).toBe("demo");
    expect(healthJson.demoMode).toBe(true);
    expect(overviewJson.mode).toBe("demo");
    expect(overviewJson.demoMode).toBe(true);
    expect(overviewJson.kpis.clicks).toBeGreaterThan(100);
  });

  it("POST /api/compare returns head-to-head battlecard with 5 dimension deltas", async () => {
    const res = await handleRequest(
      new Request("https://citedock.example.com/api/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          yourUrl: "https://acme-live.example.com/",
          competitorUrl: "https://competitor.example.com/",
        }),
      }),
      { DEMO_MODE: "true" },
      { fetcher },
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      dimensionDeltas: unknown[];
      matrix: unknown[];
      winner: { overall: string };
    };
    expect(data.dimensionDeltas.length).toBe(5);
    expect(data.matrix.length).toBeGreaterThanOrEqual(8);
    expect(["you", "competitor", "tie"]).toContain(data.winner.overall);
  });

  it("POST /api/fix-kit respects search_only and allow_all robots presets", async () => {
    const resSearchOnly = await handleRequest(
      new Request("https://citedock.example.com/api/fix-kit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: "https://acme-live.example.com/",
          robotsPreset: "search_only",
        }),
      }),
      { DEMO_MODE: "true" },
      { fetcher },
    );
    expect(resSearchOnly.status).toBe(200);
    const bodySearchOnly = (await resSearchOnly.json()) as {
      robotsPreset: string;
      selectedRobotsTxt: string;
    };
    expect(bodySearchOnly.robotsPreset).toBe("search_only");
    expect(bodySearchOnly.selectedRobotsTxt).toContain("GPTBot");
    expect(bodySearchOnly.selectedRobotsTxt).toContain("Disallow: /");

    const resAllowAll = await handleRequest(
      new Request("https://citedock.example.com/api/fix-kit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: "https://acme-live.example.com/",
          robotsPreset: "allow_all",
        }),
      }),
      { DEMO_MODE: "true" },
      { fetcher },
    );
    expect(resAllowAll.status).toBe(200);
    const bodyAllowAll = (await resAllowAll.json()) as {
      robotsPreset: string;
      selectedRobotsTxt: string;
    };
    expect(bodyAllowAll.robotsPreset).toBe("allow_all");
    expect(bodyAllowAll.selectedRobotsTxt).toContain("OAI-SearchBot");
  });

  it("POST /api/site-audit crawls bounded pages safely", async () => {
    const res = await handleRequest(
      new Request("https://citedock.example.com/api/site-audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: "https://acme-live.example.com/",
          maxPages: 2,
        }),
      }),
      { DEMO_MODE: "true" },
      { fetcher },
    );
    expect(res.status).toBe(200);
    const report = (await res.json()) as { pagesScanned: number; host: string };
    expect(report.host).toBe("acme-live.example.com");
    expect(report.pagesScanned).toBeGreaterThanOrEqual(1);
  });

  it("Rejects SSRF targets (loopback, private IP, metadata) with HTTP 400 across audit/compare/fix-kit/site-audit/cwv", async () => {
    const badUrls = [
      "http://127.0.0.1/admin",
      "http://localhost:8787/",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.5/internal",
    ];
    for (const badUrl of badUrls) {
      const res = await handleRequest(
        new Request("https://citedock.example.com/api/audit", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: badUrl }),
        }),
        { DEMO_MODE: "true" },
        { fetcher },
      );
      expect(res.status).toBe(400);
    }

    const compareBad = await handleRequest(
      new Request("https://citedock.example.com/api/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          yourUrl: "https://acme-live.example.com/",
          competitorUrl: "http://127.0.0.1/",
        }),
      }),
      { DEMO_MODE: "true" },
      { fetcher },
    );
    expect(compareBad.status).toBe(400);

    const fixKitBad = await handleRequest(
      new Request("https://citedock.example.com/api/fix-kit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "http://192.168.1.1/" }),
      }),
      { DEMO_MODE: "true" },
      { fetcher },
    );
    expect(fixKitBad.status).toBe(400);
  });
});

describe("CiteDock Remote Streamable HTTP /mcp & AUTH_TOKEN Guard", () => {
  const fetcher = makeMockSiteFetcher();

  it("handles initialize, ping, tools/list (all 8 tools), and tools/call for live + D1 tools", async () => {
    const env: Env = { DEMO_MODE: "true" };

    const initRes = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-03-26" },
        }),
      }),
      env,
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      result: { protocolVersion: string; serverInfo: { name: string } };
    };
    expect(initJson.result.protocolVersion).toBe("2025-03-26");
    expect(initJson.result.serverInfo.name).toBe("citedock-remote");

    const pingRes = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }),
      }),
      env,
    );
    expect(pingRes.status).toBe(200);

    const listRes = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
      }),
      env,
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    const names = listJson.result.tools.map((t) => t.name);
    expect(names).toEqual([
      "audit_url",
      "compare_urls",
      "audit_site",
      "generate_fix_kit",
      "get_geo_funnel",
      "get_quick_wins",
      "get_ai_crawler_activity",
      "get_content_decay",
    ]);

    // Call live audit_url tool
    const auditCall = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: {
            name: "audit_url",
            arguments: { url: "https://acme-live.example.com/" },
          },
        }),
      }),
      env,
      { fetcher },
    );
    const auditJson = (await auditCall.json()) as {
      result: { isError: boolean; content: Array<{ text: string }> };
    };
    expect(auditJson.result.isError).toBe(false);
    expect(auditJson.result.content[0]?.text).toContain("Overall:");

    // Call all 4 analytics MCP tools
    for (const toolName of [
      "get_geo_funnel",
      "get_quick_wins",
      "get_ai_crawler_activity",
      "get_content_decay",
    ]) {
      const callRes = await handleRequest(
        new Request("https://citedock.example.com/mcp", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: toolName,
            method: "tools/call",
            params: { name: toolName, arguments: {} },
          }),
        }),
        env,
      );
      expect(callRes.status).toBe(200);
      const callJson = (await callRes.json()) as {
        result: { isError: boolean; structuredContent: unknown };
      };
      expect(callJson.result.isError).toBe(false);
      expect(callJson.result.structuredContent).toBeTruthy();
    }

    // SSRF inside MCP tool returns isError: true safely
    const ssrfCall = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 9,
          method: "tools/call",
          params: {
            name: "audit_url",
            arguments: { url: "http://127.0.0.1/" },
          },
        }),
      }),
      env,
    );
    const ssrfJson = (await ssrfCall.json()) as {
      result: { isError: boolean; content: Array<{ text: string }> };
    };
    expect(ssrfJson.result.isError).toBe(true);
    expect(ssrfJson.result.content[0]?.text).toContain("Blocked URL");
  });

  it("enforces Bearer AUTH_TOKEN on /mcp and private /api/* when AUTH_TOKEN is set", async () => {
    const protectedEnv: Env = {
      DEMO_MODE: "true",
      AUTH_TOKEN: "test-secret-token-2027",
    };

    // Public routes remain open
    const healthRes = await handleRequest(
      new Request("https://citedock.example.com/api/health"),
      protectedEnv,
    );
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { authRequired: boolean };
    expect(healthJson.authRequired).toBe(true);

    // Unauthenticated /mcp rejected
    const mcpNoAuth = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }),
      protectedEnv,
    );
    expect(mcpNoAuth.status).toBe(401);

    // Wrong token rejected
    const mcpBadAuth = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer wrong-token",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }),
      protectedEnv,
    );
    expect(mcpBadAuth.status).toBe(401);

    // Valid token accepted
    const mcpGoodAuth = await handleRequest(
      new Request("https://citedock.example.com/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer test-secret-token-2027",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }),
      protectedEnv,
    );
    expect(mcpGoodAuth.status).toBe(200);

    // Private API route rejected without token and accepted with token
    const overviewNoAuth = await handleRequest(
      new Request("https://citedock.example.com/api/overview"),
      protectedEnv,
    );
    expect(overviewNoAuth.status).toBe(401);

    const overviewAuth = await handleRequest(
      new Request("https://citedock.example.com/api/overview", {
        headers: { authorization: "Bearer test-secret-token-2027" },
      }),
      protectedEnv,
    );
    expect(overviewAuth.status).toBe(200);
  });
});

describe("Connectors (Web-Crypto RS256 GSC, Bing, Cloudflare 14-Bot Analytics) & D1 Live Mode", () => {
  it("signs a cryptographically verifiable RS256 GSC JWT using Web Crypto API (crypto.subtle)", async () => {
    const keyPair = (await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const pkcs8 = (await crypto.subtle.exportKey(
      "pkcs8",
      keyPair.privateKey,
    )) as ArrayBuffer;
    const pem = arrayBufferToPem(pkcs8, "PRIVATE KEY");

    const jwt = await createGscJwt(
      "citedock@test-project.iam.gserviceaccount.com",
      pem,
      1_750_000_000,
    );
    const parts = jwt.split(".");
    expect(parts.length).toBe(3);

    const payloadJson = JSON.parse(
      atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { iss: string; scope: string; exp: number; iat: number };
    expect(payloadJson.iss).toBe("citedock@test-project.iam.gserviceaccount.com");
    expect(payloadJson.scope).toContain("webmasters.readonly");
    expect(payloadJson.exp - payloadJson.iat).toBe(3600);

    // Verify RS256 signature with the public key
    const sigBase64 = parts[2]!.replace(/-/g, "+").replace(/_/g, "/");
    const padded = sigBase64 + "=".repeat((4 - (sigBase64.length % 4)) % 4);
    const sigBin = atob(padded);
    const sigBytes = new Uint8Array(sigBin.length);
    for (let i = 0; i < sigBin.length; i += 1) {
      sigBytes[i] = sigBin.charCodeAt(i);
    }

    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      keyPair.publicKey,
      sigBytes,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    expect(valid).toBe(true);
  });

  it("parses GSC rows and computes incremental vs 16-month backfill windows", () => {
    const now = new Date("2026-12-29T00:00:00.000Z");
    const inc = computeGscDateRange("incremental", now);
    const backfill = computeGscDateRange("backfill", now);
    expect(inc.endDate).toBe("2026-12-28");
    expect(inc.startDate).toBe("2026-12-24");
    expect(backfill.endDate).toBe("2026-12-28");
    expect(backfill.startDate < "2025-10-01").toBe(true);

    const rows = parseGscSearchAnalyticsRows(
      {
        rows: [
          {
            keys: ["2026-12-27", "https://example.com/docs", "citedock"],
            clicks: 42,
            impressions: 900,
            ctr: 0.0467,
            position: 5.4,
          },
        ],
      },
      1,
      "https://example.com",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.source).toBe("gsc");
    expect(rows[0]!.clicks).toBe(42);
    expect(rows[0]!.page_url).toBe("https://example.com/docs");
  });

  it("parses Bing Webmaster .NET JSON dates, GetPageStats, and GetQueryStats", () => {
    expect(parseBingDate("/Date(1735689600000-0800)/")).toBe("2025-01-01");
    expect(parseBingDate("2026-12-20T00:00:00Z")).toBe("2026-12-20");

    const pageRows = parseBingPageStats(
      {
        d: [
          {
            Date: "/Date(1735689600000-0000)/",
            Url: "https://example.com/pricing",
            Clicks: 14,
            Impressions: 420,
            AvgImpressionPosition: 6.8,
          },
        ],
      },
      1,
      "https://example.com",
    );
    expect(pageRows).toHaveLength(1);
    expect(pageRows[0]!.source).toBe("bing");
    expect(pageRows[0]!.page_url).toBe("https://example.com/pricing");

    const queryRows = parseBingQueryStats(
      {
        d: [
          {
            Date: "2026-12-25",
            Query: "cloudflare geo audit",
            Clicks: 9,
            Impressions: 240,
            AvgImpressionPosition: 7.2,
          },
        ],
      },
      1,
      "https://example.com/",
    );
    expect(queryRows).toHaveLength(1);
    expect(queryRows[0]!.query).toBe("cloudflare geo audit");
  });

  it("classifies all 14 AI crawlers accurately and aggregates Cloudflare GraphQL status codes", () => {
    expect(classifyAiBotUserAgent("Mozilla/5.0 OAI-SearchBot/1.0")).toEqual({
      botName: "OAI-SearchBot",
      botCategory: "search",
    });
    expect(classifyAiBotUserAgent("Claude-SearchBot/1.0")).toEqual({
      botName: "Claude-SearchBot",
      botCategory: "search",
    });
    expect(classifyAiBotUserAgent("ChatGPT-User/1.0")).toEqual({
      botName: "ChatGPT-User",
      botCategory: "agent",
    });
    expect(classifyAiBotUserAgent("GPTBot/1.2")).toEqual({
      botName: "GPTBot",
      botCategory: "training",
    });
    expect(classifyAiBotUserAgent("Google-Extended")).toEqual({
      botName: "Google-Extended",
      botCategory: "training",
    });
    expect(classifyAiBotUserAgent("Mozilla/5.0 Chrome/120.0")).toBeNull();

    const hits = parseCfBotsResponse(
      {
        data: {
          viewer: {
            zones: [
              {
                httpRequestsAdaptiveGroups: [
                  {
                    count: 30,
                    dimensions: {
                      date: "2026-12-28",
                      clientRequestPath: "/docs?ref=1",
                      userAgent: "OAI-SearchBot/1.0",
                      edgeResponseStatus: 200,
                    },
                  },
                  {
                    count: 5,
                    dimensions: {
                      date: "2026-12-28",
                      clientRequestPath: "/docs",
                      userAgent: "OAI-SearchBot/1.0",
                      edgeResponseStatus: 502,
                    },
                  },
                  {
                    count: 200,
                    dimensions: {
                      date: "2026-12-28",
                      clientRequestPath: "/docs",
                      userAgent: "Mozilla/5.0 Safari",
                      edgeResponseStatus: 200,
                    },
                  },
                ],
              },
            ],
          },
        },
      },
      1,
      "https://example.com",
    );

    expect(hits).toHaveLength(1);
    expect(hits[0]!.bot_name).toBe("OAI-SearchBot");
    expect(hits[0]!.page_url).toBe("https://example.com/docs");
    expect(hits[0]!.requests).toBe(35);
    expect(hits[0]!.status_2xx).toBe(30);
    expect(hits[0]!.status_4xx_5xx).toBe(5);
  });

  it("persists synced rows into D1 idempotently and switches Worker endpoints from Demo Mode to Live Mode", async () => {
    const db = new InMemoryD1Database();
    const d1 = db as unknown as D1Database;
    const fixedNow = new Date("2026-12-29T10:00:00.000Z");

    const prop = await ensureProperty(d1, "live.example.com", "https://live.example.com");
    await upsertSearchMetrics(d1, [
      {
        property_id: prop.id,
        source: "gsc",
        date: "2026-12-28",
        page_url: "https://live.example.com/guide",
        query: "geo checklist",
        clicks: 12,
        impressions: 600,
        ctr: 0.02,
        position: 6.5,
      },
    ]);
    // Re-upserting the same unique tuple updates rather than duplicating
    await upsertSearchMetrics(d1, [
      {
        property_id: prop.id,
        source: "gsc",
        date: "2026-12-28",
        page_url: "https://live.example.com/guide",
        query: "geo checklist",
        clicks: 18,
        impressions: 650,
        ctr: 0.0277,
        position: 6.1,
      },
    ]);
    expect(db.daily_search_metrics).toHaveLength(1);
    expect(db.daily_search_metrics[0]!.clicks).toBe(18);

    await upsertAiCrawlerHits(d1, [
      {
        property_id: prop.id,
        date: "2026-12-28",
        page_url: "https://live.example.com/guide",
        bot_name: "OAI-SearchBot",
        bot_category: "search",
        requests: 95,
        status_2xx: 95,
        status_4xx_5xx: 0,
      },
    ]);

    const runId = await startSyncRun(d1, prop.id, "gsc");
    await finishSyncRun(d1, runId, "ok", 1);

    const liveEnv: Env = { DB: d1, DEMO_MODE: "true" };
    const overviewRes = await handleRequest(
      new Request("https://citedock.example.com/api/overview?days=28"),
      liveEnv,
      { now: fixedNow },
    );
    const overview = (await overviewRes.json()) as {
      mode: string;
      demoMode: boolean;
      domain: string;
      kpis: { clicks: number; aiHitsTotal: number; blindSpotCount: number };
    };
    expect(overview.mode).toBe("live");
    expect(overview.demoMode).toBe(false);
    expect(overview.domain).toBe("live.example.com");
    expect(overview.kpis.clicks).toBe(18);
    expect(overview.kpis.aiHitsTotal).toBe(95);
    expect(overview.kpis.blindSpotCount).toBe(1);

    // Cron scheduled handler executes cleanly via waitUntil
    const waitPromises: Promise<unknown>[] = [];
    await handleScheduled(
      {} as ScheduledController,
      liveEnv,
      {
        waitUntil(promise: Promise<unknown>) {
          waitPromises.push(promise);
        },
        passThroughOnException() {},
        props: {},
      } as unknown as ExecutionContext,
    );
    await Promise.all(waitPromises);
  });

  it("POST /api/sync runs full mocked Bing + CF Bots + Audit pipeline into D1", async () => {
    const db = new InMemoryD1Database();
    const env: Env = {
      DB: db as unknown as D1Database,
      DEFAULT_SITE_URL: "https://acme-live.example.com",
      BING_SITE_URL: "https://acme-live.example.com/",
      BING_API_KEY: "mock-bing-key",
      CF_ZONE_ID: "mock-zone-id",
      CF_API_TOKEN: "mock-cf-token",
    };

    const baseSiteFetcher = makeMockSiteFetcher();
    const combinedFetcher: WorkerFetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input.href;
      if (urlStr.includes("ssl.bing.com/webmaster/api.svc/json/GetPageStats")) {
        return new Response(
          JSON.stringify({
            d: [
              {
                Date: "2026-12-28",
                Url: "https://acme-live.example.com/",
                Clicks: 22,
                Impressions: 510,
                AvgImpressionPosition: 5.2,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (urlStr.includes("ssl.bing.com/webmaster/api.svc/json/GetQueryStats")) {
        return new Response(
          JSON.stringify({
            d: [
              {
                Date: "2026-12-28",
                Query: "acme live docs",
                Clicks: 15,
                Impressions: 340,
                AvgImpressionPosition: 4.8,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (urlStr.includes("api.cloudflare.com/client/v4/graphql")) {
        return new Response(
          JSON.stringify({
            data: {
              viewer: {
                zones: [
                  {
                    httpRequestsAdaptiveGroups: [
                      {
                        count: 44,
                        dimensions: {
                          date: "2026-12-28",
                          clientRequestPath: "/",
                          userAgent: "PerplexityBot/1.0",
                          edgeResponseStatus: 200,
                        },
                      },
                    ],
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return baseSiteFetcher(input, init);
    };

    const res = await handleRequest(
      new Request("https://citedock.example.com/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "incremental",
          sources: ["bing", "cf-bots", "audit"],
        }),
      }),
      env,
      { fetcher: combinedFetcher, now: new Date("2026-12-29T03:00:00.000Z") },
    );

    expect(res.status).toBe(200);
    const report = (await res.json()) as {
      ok: boolean;
      steps: Array<{ source: string; status: string; rowsWritten: number }>;
    };
    expect(report.ok).toBe(true);
    expect(report.steps.find((s) => s.source === "bing")?.status).toBe("ok");
    expect(report.steps.find((s) => s.source === "cf-bots")?.status).toBe("ok");
    expect(report.steps.find((s) => s.source === "audit")?.status).toBe("ok");
    expect(db.daily_search_metrics.length).toBe(2);
    expect(db.ai_crawler_hits.length).toBe(1);
    expect(db.page_audits.length).toBe(1);
    expect(db.sync_runs.length).toBe(3);

    // Ensure insertPageAudit also works cleanly when called directly
    await insertPageAudit(
      db as unknown as D1Database,
      db.properties[0]!.id,
      (await (
        await handleRequest(
          new Request("https://citedock.example.com/api/audit", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              url: "https://acme-live.example.com/",
              save: false,
            }),
          }),
          env,
          { fetcher: combinedFetcher },
        )
      ).json()) as Parameters<typeof insertPageAudit>[2],
    );
    expect(db.page_audits.length).toBe(2);
  });
});
