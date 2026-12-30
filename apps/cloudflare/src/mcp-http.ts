import {
  SsrfBlockedError,
  auditSite,
  auditUrl,
  compareUrls,
  isRequestedPurpose,
  type FetchLike,
  type RequestedPurpose,
  type RobotsPolicyPreset,
} from "@citedock/core";
import { verifyBearerAuth } from "./auth.js";
import {
  computeContentDecay,
  computeQuickWins,
} from "./analytics.js";
import {
  ensureProperty,
  insertPageAudit,
  queryAiCrawlerActivity,
  queryGeoFunnel,
  resolveAnalyticsDataset,
} from "./db.js";
import type { Env } from "./types.js";

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"] as const;
const SERVER_INFO = {
  name: "citedock-remote",
  version: "0.1.0",
};

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const REMOTE_MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "audit_url",
    description:
      "Run a deterministic ($0 LLM) 2027 technical SEO + GEO audit on any public URL, including the 14-bot 3-tier AI crawler matrix, llms.txt linter, entity/E-E-A-T graph, hreflang check, and static CSR render-gap risk.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public http/https URL to audit (e.g. https://example.com).",
        },
        purpose: {
          type: "string",
          enum: ["auto", "brand", "product", "article", "tool"],
          description: "Optional page-purpose override (defaults to auto).",
        },
        save: {
          type: "boolean",
          description: "Persist audit summary into D1 when database binding is active.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "compare_urls",
    description:
      "Run a head-to-head SEO + GEO competitor battlecard comparing yourUrl against competitorUrl with 5-dimension deltas, AI crawler diff, technical matrix, and top 3 quickest overtake actions.",
    inputSchema: {
      type: "object",
      properties: {
        yourUrl: {
          type: "string",
          description: "Your public page URL.",
        },
        competitorUrl: {
          type: "string",
          description: "Competitor public page URL to compare against.",
        },
      },
      required: ["yourUrl", "competitorUrl"],
    },
  },
  {
    name: "audit_site",
    description:
      "Run a bounded multi-page SEO + GEO crawl (1 to 10 pages, default 5) discovering sitemap and navigation URLs and surfacing cross-page conflicts (duplicate titles, canonical mismatches, noindex in sitemap, blocked AI bots).",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Seed public URL of the site to crawl.",
        },
        maxPages: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          description: "Maximum pages to crawl (1..10, default 5).",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "generate_fix_kit",
    description:
      "Generate a tailored, ready-to-deploy Fix Kit for a public URL: llms.txt, 2-preset robots.txt (search_only vs allow_all), linked JSON-LD @graph, and <head> meta + hreflang patch.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public URL to inspect and generate fix artifacts for.",
        },
        robotsPreset: {
          type: "string",
          enum: ["search_only", "allow_all"],
          description:
            "robots.txt policy preset: search_only (Allow AI Search, Block Training) or allow_all.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "get_geo_funnel",
    description:
      "Query CiteDock's unified per-page GEO Funnel from D1 joining AI crawler hits (14 bots) x on-page GEO/SEO/2027 audit scores x GSC & Bing organic search clicks/impressions/CTR/position.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          minimum: 1,
          maximum: 365,
          description: "Lookback window in days (default 28).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "Maximum pages to return (default 25).",
        },
      },
    },
  },
  {
    name: "get_quick_wins",
    description:
      "Identify high-impression organic search queries ranking in positions 4-15 with low CTR from D1 search metrics (GSC + Bing) and prioritize by estimated click upside.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          minimum: 1,
          maximum: 365,
          description: "Lookback window in days (default 28).",
        },
        minImpressions: {
          type: "integer",
          minimum: 10,
          description: "Minimum impressions threshold (default 200).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          description: "Maximum quick wins to return (default 10).",
        },
      },
    },
  },
  {
    name: "get_ai_crawler_activity",
    description:
      "Inspect incoming traffic across CiteDock's 14 AI crawlers (OAI-SearchBot, Claude-SearchBot, PerplexityBot, ChatGPT-User, GPTBot, ClaudeBot, etc.) from Cloudflare Analytics stored in D1, including 2xx vs 4xx/5xx health and AI blind-spot pages.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          minimum: 1,
          maximum: 365,
          description: "Lookback window in days (default 28).",
        },
      },
    },
  },
  {
    name: "get_content_decay",
    description:
      "Detect pages experiencing organic click decline in the most recent 28 days compared to the prior 28-day baseline, enriched with latest on-page GEO score and AI crawler traffic.",
    inputSchema: {
      type: "object",
      properties: {
        minPriorClicks: {
          type: "integer",
          minimum: 1,
          description: "Minimum baseline prior-28d clicks required (default 15).",
        },
        minDropPercent: {
          type: "number",
          minimum: 5,
          description: "Minimum percentage click drop to flag (default 15).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          description: "Maximum decaying pages to return (default 10).",
        },
      },
    },
  },
] as const;

function jsonRpcResponse(
  body: JsonRpcResponse,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function asString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing or invalid string argument: ${field}`);
  }
  return value.trim();
}

function asOptionalInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || value === null || value === "") return fallback;
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export interface McpHandlerOptions {
  fetcher?: FetchLike;
  now?: Date;
}

async function executeMcpTool(
  name: string,
  args: Record<string, unknown>,
  env: Env,
  options: McpHandlerOptions = {},
): Promise<{
  summary: string;
  data: unknown;
}> {
  switch (name) {
    case "audit_url": {
      const url = asString(args.url, "url");
      const rawPurpose = typeof args.purpose === "string" ? args.purpose : "auto";
      const purpose: RequestedPurpose = isRequestedPurpose(rawPurpose)
        ? rawPurpose
        : "auto";
      const report = await auditUrl(url, {
        purpose,
        fetcher: options.fetcher,
        now: options.now,
      });

      if (args.save === true && env.DB) {
        try {
          const parsed = new URL(report.finalUrl);
          const prop = await ensureProperty(
            env.DB,
            parsed.hostname,
            parsed.origin,
          );
          await insertPageAudit(env.DB, prop.id, report);
        } catch {
          // Non-fatal persistence failure (e.g. local unmigrated DB)
        }
      }

      const summary = [
        `Audit for ${report.finalUrl}`,
        `Overall: ${report.overallScore}/100 (${report.overallGrade}) | GEO: ${report.geo.score}/100 (${report.geo.grade}) | SEO: ${report.seo.score}/100 (${report.seo.grade}) | 2027 Readiness: ${report.intelligence.readinessSummary.score}/100`,
        `AI Crawlers: Search ${report.intelligence.aiEcosystem.summary.searchAllowed}/${report.intelligence.aiEcosystem.summary.searchTotal}, Agents ${report.intelligence.aiEcosystem.summary.agentAllowed}/${report.intelligence.aiEcosystem.summary.agentTotal}, Training Blocked ${report.intelligence.aiEcosystem.summary.trainingBlocked}/${report.intelligence.aiEcosystem.summary.trainingTotal} (${report.intelligence.aiEcosystem.summary.policyProfile})`,
        `llms.txt: ${report.intelligence.aiEcosystem.llmsTxt.status} (${report.intelligence.aiEcosystem.llmsTxt.score}/100) | Render Gap Risk: ${report.renderRisk.riskLevel}`,
      ].join("\n");

      return { summary, data: report };
    }

    case "compare_urls": {
      const yourUrl = asString(args.yourUrl, "yourUrl");
      const competitorUrl = asString(args.competitorUrl, "competitorUrl");
      const report = await compareUrls(yourUrl, competitorUrl, {
        fetcher: options.fetcher,
        now: options.now,
      });
      const summary = [
        `Battlecard: ${report.your.host} vs ${report.competitor.host}`,
        `Overall Winner: ${report.winner.overall} | GEO Delta: ${report.winner.geoDelta >= 0 ? "+" : ""}${report.winner.geoDelta} | SEO Delta: ${report.winner.seoDelta >= 0 ? "+" : ""}${report.winner.seoDelta}`,
        `Top Overtake Moves: ${report.quickestOvertake.map((a) => `#${a.rank} ${a.title}`).join("; ") || "None"}`,
      ].join("\n");
      return { summary, data: report };
    }

    case "audit_site": {
      const url = asString(args.url, "url");
      const maxPages = asOptionalInt(args.maxPages, 5, 1, 10);
      const report = await auditSite(url, {
        maxPages,
        fetcher: options.fetcher,
        now: options.now,
      });
      const summary = [
        `Site Audit for ${report.host} (${report.pagesScanned}/${report.pagesDiscovered} pages)`,
        `Avg GEO: ${report.avgGeo}/100 | Avg SEO: ${report.avgSeo}/100 | Avg 2027 Readiness: ${report.avgReadiness}/100 | Overall: ${report.overallScore}/100 (${report.overallGrade})`,
        `Cross-Page Issues: ${report.issues.length}`,
      ].join("\n");
      return { summary, data: report };
    }

    case "generate_fix_kit": {
      const url = asString(args.url, "url");
      const robotsPreset: RobotsPolicyPreset =
        args.robotsPreset === "allow_all" ? "allow_all" : "search_only";
      const report = await auditUrl(url, {
        fetcher: options.fetcher,
        now: options.now,
      });
      const selectedRobots = report.fixKit.artifacts.robotsTxt.presets[robotsPreset];
      const payload = {
        url: report.url,
        finalUrl: report.finalUrl,
        host: report.host,
        detectedPurpose: report.fixKit.detectedPurpose,
        robotsPreset,
        selectedRobotsTxt: selectedRobots.code,
        fixKit: report.fixKit,
      };
      const summary = `Generated Fix Kit for ${report.finalUrl} (purpose: ${report.fixKit.detectedPurpose}, robots preset: ${robotsPreset}): llms.txt, robots.txt, JSON-LD @graph, and <head> meta patch.`;
      return { summary, data: payload };
    }

    case "get_geo_funnel": {
      const days = asOptionalInt(args.days, 28, 1, 365);
      const limit = asOptionalInt(args.limit, 25, 1, 100);
      const funnel = await queryGeoFunnel(env, { days, limit, now: options.now });
      const blindSpotCount = funnel.rows.filter((r) => r.blindSpot).length;
      const summary = `GEO Funnel for ${funnel.domain} (${funnel.mode} mode, ${funnel.days}d): ${funnel.rows.length} pages returned, ${blindSpotCount} AI crawler blind spots flagged.`;
      return { summary, data: funnel };
    }

    case "get_quick_wins": {
      const days = asOptionalInt(args.days, 28, 1, 365);
      const minImpressions = asOptionalInt(args.minImpressions, 200, 10, 100_000);
      const limit = asOptionalInt(args.limit, 10, 1, 50);
      const { dataset } = await resolveAnalyticsDataset(env, {
        days,
        now: options.now,
      });
      const wins = computeQuickWins(dataset, { days, minImpressions, limit });
      const payload = {
        mode: dataset.mode,
        demoMode: dataset.mode === "demo",
        domain: dataset.domain,
        days,
        quickWins: wins,
      };
      const summary = `Found ${wins.length} Quick Win queries for ${dataset.domain} (${dataset.mode} mode, ${days}d, pos 4-15, low CTR).`;
      return { summary, data: payload };
    }

    case "get_ai_crawler_activity": {
      const days = asOptionalInt(args.days, 28, 1, 365);
      const activity = await queryAiCrawlerActivity(env, {
        days,
        now: options.now,
      });
      const summary = `AI Crawler Activity for ${activity.domain} (${activity.mode} mode, ${days}d): ${activity.totalRequests} requests across 14 bots (Search: ${activity.byCategory.search}, Agents: ${activity.byCategory.agent}, Training: ${activity.byCategory.training}; Error Rate: ${(activity.errorRate * 100).toFixed(1)}%).`;
      return { summary, data: activity };
    }

    case "get_content_decay": {
      const minPriorClicks = asOptionalInt(args.minPriorClicks, 15, 1, 100_000);
      const minDropPercent = asOptionalInt(args.minDropPercent, 15, 5, 100);
      const limit = asOptionalInt(args.limit, 10, 1, 50);
      const { dataset } = await resolveAnalyticsDataset(env, {
        days: 56,
        now: options.now,
      });
      const decay = computeContentDecay(dataset, {
        minPriorClicks,
        minDropPercent,
        limit,
      });
      const payload = {
        mode: dataset.mode,
        demoMode: dataset.mode === "demo",
        domain: dataset.domain,
        comparisonWindow: "recent 28d vs prior 28d",
        decayingPages: decay,
      };
      const summary = `Detected ${decay.length} decaying pages for ${dataset.domain} (${dataset.mode} mode, recent 28d vs prior 28d click drop >= ${minDropPercent}%).`;
      return { summary, data: payload };
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export async function handleMcpRequest(
  request: Request,
  env: Env,
  options: McpHandlerOptions = {},
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type, authorization, mcp-session-id",
      },
    });
  }

  if (request.method !== "POST") {
    return new Response(
      JSON.stringify({
        name: SERVER_INFO.name,
        version: SERVER_INFO.version,
        transport: "streamable-http",
        protocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
        tools: REMOTE_MCP_TOOLS.map((t) => t.name),
        hint: "Send JSON-RPC 2.0 POST requests to /mcp (initialize, tools/list, tools/call, ping).",
      }),
      {
        status: 405,
        headers: {
          allow: "POST, OPTIONS",
          "content-type": "application/json; charset=utf-8",
        },
      },
    );
  }

  const authorized = await verifyBearerAuth(request, env);
  if (!authorized) {
    return jsonRpcResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32001,
          message: "Unauthorized: valid Authorization: Bearer <AUTH_TOKEN> header required.",
        },
      },
      401,
    );
  }

  let body: JsonRpcRequest;
  try {
    body = (await request.json()) as JsonRpcRequest;
  } catch {
    return jsonRpcResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON body." },
      },
      400,
    );
  }

  if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return jsonRpcResponse(
      {
        jsonrpc: "2.0",
        id: body?.id ?? null,
        error: {
          code: -32600,
          message: "Invalid Request: expected JSON-RPC 2.0 envelope with method.",
        },
      },
      400,
    );
  }

  const id = body.id ?? null;

  switch (body.method) {
    case "initialize": {
      const requestedVersion =
        typeof body.params?.protocolVersion === "string"
          ? body.params.protocolVersion
          : SUPPORTED_PROTOCOL_VERSIONS[0];
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(
        requestedVersion as (typeof SUPPORTED_PROTOCOL_VERSIONS)[number],
      )
        ? requestedVersion
        : SUPPORTED_PROTOCOL_VERSIONS[0];

      return jsonRpcResponse({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
          instructions:
            "CiteDock remote MCP server provides 4 live deterministic SEO+GEO audit tools and 4 D1 search/AI-crawler funnel analytics tools.",
        },
      });
    }

    case "notifications/initialized": {
      return new Response(null, { status: 202 });
    }

    case "ping": {
      return jsonRpcResponse({
        jsonrpc: "2.0",
        id,
        result: {},
      });
    }

    case "tools/list": {
      return jsonRpcResponse({
        jsonrpc: "2.0",
        id,
        result: {
          tools: REMOTE_MCP_TOOLS,
        },
      });
    }

    case "tools/call": {
      const toolName =
        typeof body.params?.name === "string" ? body.params.name : "";
      const toolArgs =
        body.params?.arguments && typeof body.params.arguments === "object"
          ? (body.params.arguments as Record<string, unknown>)
          : {};

      if (!toolName) {
        return jsonRpcResponse({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Invalid params: missing tool name." },
        });
      }

      if (!REMOTE_MCP_TOOLS.some((t) => t.name === toolName)) {
        return jsonRpcResponse({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: `Unknown tool: ${toolName}` },
        });
      }

      try {
        const { summary, data } = await executeMcpTool(
          toolName,
          toolArgs,
          env,
          options,
        );
        return jsonRpcResponse({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: `${summary}\n\n${JSON.stringify(data, null, 2)}`,
              },
            ],
            structuredContent: data,
            isError: false,
          },
        });
      } catch (err) {
        const message =
          err instanceof SsrfBlockedError
            ? `Blocked URL (SSRF protection): ${err.message}`
            : err instanceof Error
              ? err.message
              : String(err);

        return jsonRpcResponse({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Error: ${message}` }],
            isError: true,
          },
        });
      }
    }

    default: {
      return jsonRpcResponse({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32601,
          message: `Method not found: ${body.method}`,
        },
      });
    }
  }
}
