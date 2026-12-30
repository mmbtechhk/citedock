import {
  auditSite,
  auditUrl,
  compareUrls,
  fetchPageSpeedCwv,
  isRequestedPurpose,
  PsiUrlBlockedError,
  SITE_AUDIT_DEFAULT_PAGES,
  SITE_AUDIT_MAX_PAGES,
  SITE_AUDIT_MIN_PAGES,
  SsrfBlockedError,
  type FetchLike,
  type PsiStrategy,
  type RequestedPurpose,
  type RobotsPolicyPreset,
} from "@citedock/core";
import {
  analyzeRenderGapNode,
  createNodeSafeFetch,
  resolvePublicHost,
} from "@citedock/core/node";

export type McpToolName =
  | "audit_url"
  | "compare_urls"
  | "audit_site"
  | "generate_fix_kit"
  | "check_render_gap"
  | "check_cwv";

export interface McpToolDefinition {
  name: McpToolName;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, Record<string, unknown>>;
    required: string[];
    additionalProperties: false;
  };
  annotations: {
    title: string;
    readOnlyHint: true;
    destructiveHint: false;
    idempotentHint: true;
    openWorldHint: true;
  };
}

export interface McpTextContent {
  type: "text";
  text: string;
}

export interface McpCallToolResult {
  content: McpTextContent[];
  isError?: boolean;
}

export interface McpToolDependencies {
  fetcher?: FetchLike;
  psiFetcher?: FetchLike;
  resolveHost?: (hostname: string) => Promise<unknown>;
  auditUrlFn?: typeof auditUrl;
  compareUrlsFn?: typeof compareUrls;
  auditSiteFn?: typeof auditSite;
  fetchCwvFn?: typeof fetchPageSpeedCwv;
  renderGapFn?: typeof analyzeRenderGapNode;
}

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "audit_url",
    description:
      "Run a deterministic ($0 LLM) 2027 SEO + GEO audit on a public URL, including 5-dimension GEO scoring, 18 technical SEO checks, 14-bot 3-tier AI crawler matrix, llms.txt structural linter, entity E-E-A-T & hreflang audit, and static render-gap risk.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public HTTP or HTTPS URL to audit (e.g. https://example.com).",
        },
        purpose: {
          type: "string",
          enum: ["auto", "brand", "product", "article", "tool"],
          description: "Optional page-purpose classification override (default: auto).",
        },
        includeFixKit: {
          type: "boolean",
          description: "Include full 4-artifact Fix Kit in the JSON payload (default: true).",
        },
        probeLlmsFull: {
          type: "boolean",
          description: "Probe /llms-full.txt alongside /llms.txt (default: true).",
        },
        timeoutMs: {
          type: "integer",
          minimum: 1000,
          maximum: 60000,
          description: "HTTP fetch timeout in milliseconds (1000-60000).",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Audit URL (SEO + GEO + 14 AI Bots)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "compare_urls",
    description:
      "Compare your public URL head-to-head against a competitor URL across GEO (5 dimensions), technical SEO, 14-bot AI crawler posture, llms.txt, JSON-LD entity graph, and top 3 quickest overtake actions.",
    inputSchema: {
      type: "object",
      properties: {
        yourUrl: {
          type: "string",
          description: "Your public HTTP/HTTPS URL.",
        },
        competitorUrl: {
          type: "string",
          description: "Competitor public HTTP/HTTPS URL.",
        },
        purpose: {
          type: "string",
          enum: ["auto", "brand", "product", "article", "tool"],
          description: "Optional page-purpose override applied to both URLs (default: auto).",
        },
        timeoutMs: {
          type: "integer",
          minimum: 1000,
          maximum: 60000,
          description: "HTTP fetch timeout in milliseconds (1000-60000).",
        },
      },
      required: ["yourUrl", "competitorUrl"],
      additionalProperties: false,
    },
    annotations: {
      title: "Compare URLs (GEO/SEO Battlecard)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "audit_site",
    description:
      "Run a bounded multi-page crawl (default 5 pages, max 10) on a single public origin using sitemap.xml and navigation discovery, returning site averages, per-page scorecard, cross-page conflicts (duplicate titles/descriptions, canonical/hreflang/noindex issues), and prioritized actions.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Seed public HTTP/HTTPS URL for the site crawl.",
        },
        maxPages: {
          type: "integer",
          minimum: SITE_AUDIT_MIN_PAGES,
          maximum: SITE_AUDIT_MAX_PAGES,
          description: `Maximum same-origin pages to crawl (${SITE_AUDIT_MIN_PAGES}-${SITE_AUDIT_MAX_PAGES}, default: ${SITE_AUDIT_DEFAULT_PAGES}).`,
        },
        purpose: {
          type: "string",
          enum: ["auto", "brand", "product", "article", "tool"],
          description: "Optional page-purpose override (default: auto).",
        },
        timeoutMs: {
          type: "integer",
          minimum: 1000,
          maximum: 60000,
          description: "Per-request HTTP timeout in milliseconds (1000-60000).",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Audit Multi-Page Site",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "generate_fix_kit",
    description:
      "Audit a public URL and generate 4 ready-to-deploy 2027 SEO + GEO artifacts: llms.txt, 2-preset robots.txt (search_only or allow_all), linked JSON-LD @graph (schema.jsonld), and <head> SEO + bilingual hreflang meta patch (meta-head.html).",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public HTTP/HTTPS URL to generate Fix Kit artifacts for.",
        },
        robotsPreset: {
          type: "string",
          enum: ["search_only", "allow_all"],
          description: "robots.txt AI policy preset (default: search_only).",
        },
        purpose: {
          type: "string",
          enum: ["auto", "brand", "product", "article", "tool"],
          description: "Optional page-purpose override (default: auto).",
        },
        timeoutMs: {
          type: "integer",
          minimum: 1000,
          maximum: 60000,
          description: "HTTP fetch timeout in milliseconds (1000-60000).",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Generate 2027 Fix Kit",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "check_render_gap",
    description:
      "Detect AI bot JavaScript rendering blind spots by comparing raw HTTP HTML against an isolated Headless Chrome rendered DOM snapshot (with automatic static CSR heuristic fallback when Chrome is unavailable).",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public HTTP/HTTPS URL to check for JS rendering blind spots.",
        },
        force: {
          type: "boolean",
          description: "Bypass the 15-minute in-memory cache (default: false).",
        },
        timeoutMs: {
          type: "integer",
          minimum: 1000,
          maximum: 45000,
          description: "Headless Chrome render timeout in milliseconds (1000-45000).",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Check JS Render Gap (AI Bot Blind-Spot Detector)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: "check_cwv",
    description:
      "Fetch Google PageSpeed Insights v5 Lighthouse Lab metrics and CrUX real-user Field Core Web Vitals (LCP, INP, CLS, FCP, TBT, TTFB) plus top performance optimization opportunities.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public HTTP/HTTPS URL to analyze with PageSpeed Insights.",
        },
        strategy: {
          type: "string",
          enum: ["mobile", "desktop"],
          description: "Lighthouse & CrUX device strategy (default: mobile).",
        },
        force: {
          type: "boolean",
          description: "Bypass the 30-minute in-memory PSI cache (default: false).",
        },
        timeoutMs: {
          type: "integer",
          minimum: 1000,
          maximum: 60000,
          description: "PSI API request timeout in milliseconds (1000-60000).",
        },
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Check Core Web Vitals (PSI + CrUX)",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
] as const;

export function isMcpToolName(name: string): name is McpToolName {
  return MCP_TOOLS.some((t) => t.name === name);
}

class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolInputError";
  }
}

function asArgsObject(raw: unknown): Record<string, unknown> {
  if (raw === undefined) return {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ToolInputError("Tool arguments must be a JSON object.");
  }
  return raw as Record<string, unknown>;
}

function assertAllowedKeys(
  args: Record<string, unknown>,
  allowed: readonly string[],
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(args)) {
    if (!allowedSet.has(key)) {
      throw new ToolInputError(`Unexpected argument "${key}".`);
    }
  }
}

function requireNonEmptyString(
  args: Record<string, unknown>,
  key: string,
): string {
  const val = args[key];
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new ToolInputError(`Argument "${key}" must be a non-empty string.`);
  }
  return val.trim();
}

function optionalBoolean(
  args: Record<string, unknown>,
  key: string,
  defaultValue: boolean,
): boolean {
  const val = args[key];
  if (val === undefined) return defaultValue;
  if (typeof val !== "boolean") {
    throw new ToolInputError(`Argument "${key}" must be a boolean.`);
  }
  return val;
}

function optionalBoundedInt(
  args: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
): number | undefined {
  const val = args[key];
  if (val === undefined) return undefined;
  if (typeof val !== "number" || !Number.isInteger(val) || val < min || val > max) {
    throw new ToolInputError(
      `Argument "${key}" must be an integer between ${min} and ${max}.`,
    );
  }
  return val;
}

function optionalPurpose(args: Record<string, unknown>): RequestedPurpose {
  const val = args.purpose;
  if (val === undefined) return "auto";
  if (typeof val !== "string" || !isRequestedPurpose(val)) {
    throw new ToolInputError(
      'Argument "purpose" must be one of: auto, brand, product, article, tool.',
    );
  }
  return val;
}

function optionalRobotsPreset(
  args: Record<string, unknown>,
): RobotsPolicyPreset {
  const val = args.robotsPreset;
  if (val === undefined) return "search_only";
  if (val !== "search_only" && val !== "allow_all") {
    throw new ToolInputError(
      'Argument "robotsPreset" must be "search_only" or "allow_all".',
    );
  }
  return val;
}

function optionalStrategy(args: Record<string, unknown>): PsiStrategy {
  const val = args.strategy;
  if (val === undefined) return "mobile";
  if (val !== "mobile" && val !== "desktop") {
    throw new ToolInputError(
      'Argument "strategy" must be "mobile" or "desktop".',
    );
  }
  return val;
}

function okResult(summary: string, data: unknown): McpCallToolResult {
  return {
    content: [
      { type: "text", text: summary },
      { type: "text", text: JSON.stringify(data, null, 2) },
    ],
    isError: false,
  };
}

function errorResult(code: string, message: string): McpCallToolResult {
  return {
    content: [
      { type: "text", text: `Error [${code}]: ${message}` },
      {
        type: "text",
        text: JSON.stringify({ error: { code, message } }, null, 2),
      },
    ],
    isError: true,
  };
}

export async function executeMcpTool(
  name: McpToolName,
  rawArgs: unknown,
  deps: McpToolDependencies = {},
): Promise<McpCallToolResult> {
  try {
    const args = asArgsObject(rawArgs);

    const makeFetcher = (timeoutMs?: number): FetchLike =>
      deps.fetcher ?? createNodeSafeFetch({ timeoutMs });

    if (name === "audit_url") {
      assertAllowedKeys(args, [
        "url",
        "purpose",
        "includeFixKit",
        "probeLlmsFull",
        "timeoutMs",
      ]);
      const url = requireNonEmptyString(args, "url");
      const purpose = optionalPurpose(args);
      const includeFixKit = optionalBoolean(args, "includeFixKit", true);
      const probeLlmsFull = optionalBoolean(args, "probeLlmsFull", true);
      const timeoutMs = optionalBoundedInt(args, "timeoutMs", 1000, 60_000);

      const report = await (deps.auditUrlFn ?? auditUrl)(url, {
        fetcher: makeFetcher(timeoutMs),
        purpose,
        probeLlmsFull,
        timeoutMs,
      });

      const ai = report.intelligence.aiEcosystem;
      const rs = report.intelligence.readinessSummary;
      const summary = [
        `CiteDock Audit: ${report.finalUrl}`,
        `Overall: ${report.overallScore.toFixed(1)}/100 (${report.overallGrade}) | GEO: ${report.geo.score.toFixed(1)} (${report.geo.grade}) | SEO: ${report.seo.score.toFixed(1)} (${report.seo.grade}) | 2027 Readiness: ${rs.score}/100 (${rs.label})`,
        `AI Crawlers: Search ${ai.summary.searchAllowed}/${ai.summary.searchTotal}, Live Agents ${ai.summary.agentAllowed}/${ai.summary.agentTotal}, Training ${ai.summary.trainingBlocked} blocked (${ai.summary.policyProfile}) | /llms.txt: ${ai.llmsTxt.status} (${ai.llmsTxt.score}/100) | Render Risk: ${report.renderRisk.riskLevel}`,
      ].join("\n");

      const payload = includeFixKit
        ? report
        : (({ fixKit: _omitted, ...rest }) => {
            void _omitted;
            return rest;
          })(report);

      return okResult(summary, payload);
    }

    if (name === "compare_urls") {
      assertAllowedKeys(args, ["yourUrl", "competitorUrl", "purpose", "timeoutMs"]);
      const yourUrl = requireNonEmptyString(args, "yourUrl");
      const competitorUrl = requireNonEmptyString(args, "competitorUrl");
      const purpose = optionalPurpose(args);
      const timeoutMs = optionalBoundedInt(args, "timeoutMs", 1000, 60_000);

      const comparison = await (deps.compareUrlsFn ?? compareUrls)(
        yourUrl,
        competitorUrl,
        {
          fetcher: makeFetcher(timeoutMs),
          purpose,
          timeoutMs,
        },
      );

      const { report: _yRep, ...yourCompact } = comparison.your;
      const { report: _cRep, ...compCompact } = comparison.competitor;
      void _yRep;
      void _cRep;

      const compactPayload = {
        ...comparison,
        your: yourCompact,
        competitor: compCompact,
      };

      const summary = [
        `CiteDock Comparison: ${comparison.your.host} vs ${comparison.competitor.host}`,
        `Winner: ${comparison.winner.overall} | GEO delta: ${comparison.winner.geoDelta >= 0 ? "+" : ""}${comparison.winner.geoDelta.toFixed(1)} | SEO delta: ${comparison.winner.seoDelta >= 0 ? "+" : ""}${comparison.winner.seoDelta.toFixed(1)} | 2027 Readiness delta: ${comparison.winner.readinessDelta >= 0 ? "+" : ""}${comparison.winner.readinessDelta.toFixed(1)}`,
        `Top Overtake Action: ${comparison.quickestOvertake[0]?.title ?? "None"}`,
      ].join("\n");

      return okResult(summary, compactPayload);
    }

    if (name === "audit_site") {
      assertAllowedKeys(args, ["url", "maxPages", "purpose", "timeoutMs"]);
      const url = requireNonEmptyString(args, "url");
      const maxPages =
        optionalBoundedInt(
          args,
          "maxPages",
          SITE_AUDIT_MIN_PAGES,
          SITE_AUDIT_MAX_PAGES,
        ) ?? SITE_AUDIT_DEFAULT_PAGES;
      const purpose = optionalPurpose(args);
      const timeoutMs = optionalBoundedInt(args, "timeoutMs", 1000, 60_000);

      const report = await (deps.auditSiteFn ?? auditSite)(url, {
        fetcher: makeFetcher(timeoutMs),
        maxPages,
        purpose,
        timeoutMs,
      });

      const summary = [
        `CiteDock Site Audit: ${report.seedUrl}`,
        `Scanned ${report.pagesScanned}/${report.maxPages} pages (${report.pagesDiscovered} discovered, sitemap: ${report.sitemapFound ? `${report.sitemapUrlCount} URLs` : "not found"})`,
        `Site Averages: Overall ${report.overallScore.toFixed(1)}/100 (${report.overallGrade}) | GEO ${report.avgGeo.toFixed(1)} | SEO ${report.avgSeo.toFixed(1)} | Readiness ${report.avgReadiness.toFixed(1)} | Cross-page issues: ${report.issues.length}`,
      ].join("\n");

      return okResult(summary, report);
    }

    if (name === "generate_fix_kit") {
      assertAllowedKeys(args, ["url", "robotsPreset", "purpose", "timeoutMs"]);
      const url = requireNonEmptyString(args, "url");
      const robotsPreset = optionalRobotsPreset(args);
      const purpose = optionalPurpose(args);
      const timeoutMs = optionalBoundedInt(args, "timeoutMs", 1000, 60_000);

      const report = await (deps.auditUrlFn ?? auditUrl)(url, {
        fetcher: makeFetcher(timeoutMs),
        purpose,
        timeoutMs,
      });

      const robotsArtifact = report.fixKit.artifacts.robotsTxt.presets[robotsPreset];
      const files = {
        "llms.txt": report.fixKit.artifacts.llmsTxt.code,
        "robots.txt": robotsArtifact.code,
        "schema.jsonld": `${(report.fixKit.artifacts.jsonLd.rawJson ?? report.fixKit.artifacts.jsonLd.code).trimEnd()}\n`,
        "meta-head.html": report.fixKit.artifacts.metaHead.code,
      };

      const summary = [
        `CiteDock Fix Kit generated for ${report.finalUrl} (robots preset: ${robotsPreset})`,
        `Artifacts ready: llms.txt, robots.txt, schema.jsonld, meta-head.html`,
      ].join("\n");

      return okResult(summary, {
        url: report.url,
        finalUrl: report.finalUrl,
        host: report.host,
        robotsPreset,
        files,
        fixKit: report.fixKit,
      });
    }

    if (name === "check_render_gap") {
      assertAllowedKeys(args, ["url", "force", "timeoutMs"]);
      const url = requireNonEmptyString(args, "url");
      const force = optionalBoolean(args, "force", false);
      const timeoutMs = optionalBoundedInt(args, "timeoutMs", 1000, 45_000);

      const report = await (deps.renderGapFn ?? analyzeRenderGapNode)(url, {
        fetcher: makeFetcher(timeoutMs),
        force,
        timeoutMs,
      });

      const summary = [
        `CiteDock Render-Gap (${report.mode}): ${report.finalUrl}`,
        `Risk: ${report.riskLevel}${report.jsDependencyPercent !== null ? ` (${report.jsDependencyPercent}% JS-dependent)` : ""} — ${report.verdict}`,
      ].join("\n");

      return okResult(summary, report);
    }

    // check_cwv
    assertAllowedKeys(args, ["url", "strategy", "force", "timeoutMs"]);
    const url = requireNonEmptyString(args, "url");
    const strategy = optionalStrategy(args);
    const force = optionalBoolean(args, "force", false);
    const timeoutMs = optionalBoundedInt(args, "timeoutMs", 1000, 60_000);

    const report = await (deps.fetchCwvFn ?? fetchPageSpeedCwv)(url, strategy, {
      fetcher: deps.psiFetcher,
      resolveHost: deps.resolveHost ?? resolvePublicHost,
      force,
      timeoutMs,
    });

    const summary =
      report.source === "unavailable"
        ? `CiteDock CWV (${report.strategy}): ${report.url} — Unavailable (${report.unavailableReason ?? "PSI unavailable"})`
        : [
            `CiteDock CWV (${report.strategy}): ${report.url}`,
            `Lighthouse Perf: ${report.scores.performance ?? "n/a"} | Lab LCP: ${report.labMetrics.lcpMs.value ?? "n/a"}ms | CLS: ${report.labMetrics.cls.value ?? "n/a"} | Field CrUX: ${report.fieldCrux.available ? (report.fieldCrux.overallCategory ?? "available") : "unavailable"}`,
          ].join("\n");

    return okResult(summary, report);
  } catch (err) {
    if (err instanceof ToolInputError) {
      return errorResult("INVALID_ARGUMENTS", err.message);
    }
    if (err instanceof SsrfBlockedError || err instanceof PsiUrlBlockedError) {
      return errorResult("SSRF_BLOCKED", err.message);
    }
    const message = err instanceof Error ? err.message : String(err);
    return errorResult("EXECUTION_ERROR", message);
  }
}
