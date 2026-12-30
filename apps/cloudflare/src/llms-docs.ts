import { REMOTE_MCP_TOOLS } from "./mcp-http.js";
import type { Env } from "./types.js";

function resolveBaseUrl(request: Request, env: Env): string {
  const configured = env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  return new URL(request.url).origin;
}

export function buildWorkerLlmsTxt(request: Request, env: Env): string {
  const baseUrl = resolveBaseUrl(request, env);
  return `# CiteDock Cloudflare Worker

> Self-hosted deterministic SEO + GEO cockpit running on Cloudflare Workers + D1 with daily Cron syncs, a 14-bot AI crawler matrix, Fix Kit generator, Swiss editorial dashboard, and a remote Streamable HTTP MCP server.

## Primary Endpoints

- [Editorial GEO Funnel Dashboard](${baseUrl}/): 4-tab workbench (GEO Funnel & Insights, Live URL Audit & Fix Kit, Competitor Battlecard, Connect MCP & Sync)
- [Remote Streamable HTTP MCP](${baseUrl}/mcp): JSON-RPC 2.0 MCP endpoint exposing 8 tools (4 live audit + 4 private D1 search/AI analytics)
- [Full Machine Documentation](${baseUrl}/llms-full.txt): Complete API contract, D1 schema, environment variables, and MCP tool schemas
- [Health Check](${baseUrl}/api/health): Service status, active mode (demo/live), and connector readiness

## REST API

- [Overview KPIs](${baseUrl}/api/overview): Search clicks/impressions, AI crawler hits, avg GEO/SEO scores, daily trend
- [Unified GEO Funnel](${baseUrl}/api/funnel): Per-page join of 14-bot AI hits x on-page GEO/SEO audits x GSC/Bing metrics
- [Actionable Insights](${baseUrl}/api/insights): Quick Wins, Content Decay, Keyword Cannibalization, and AI Crawler Blind Spots
- [AI Crawler Activity](${baseUrl}/api/crawlers): 14-bot 3-tier breakdown (Search / Agent / Training) and 2xx vs 4xx/5xx health
- [Live URL Audit](${baseUrl}/api/audit): POST \`{ "url": "https://example.com" }\` for full deterministic 2027 SEO+GEO audit + Fix Kit
- [Competitor Battlecard](${baseUrl}/api/compare): POST \`{ "yourUrl": "...", "competitorUrl": "..." }\` for head-to-head comparison
- [Fix Kit Generator](${baseUrl}/api/fix-kit): POST \`{ "url": "https://example.com", "robotsPreset": "search_only" }\`

## Remote MCP Tools (${REMOTE_MCP_TOOLS.length})

${REMOTE_MCP_TOOLS.map((t) => `- \`${t.name}\`: ${t.description}`).join("\n")}
`;
}

export function buildWorkerLlmsFullTxt(request: Request, env: Env): string {
  const baseUrl = resolveBaseUrl(request, env);
  return `# CiteDock Cloudflare Worker — Full Reference

> Self-hosted Cloudflare Workers + D1 deployment of CiteDock (@citedock/core + D1 analytics + Cron + Remote /mcp). Zero LLM token cost for deterministic SEO + GEO auditing.

Base URL: \`${baseUrl}\`
Authentication: Optional \`Authorization: Bearer <AUTH_TOKEN>\` header (enforced on \`/mcp\` and private \`/api/*\` routes whenever \`AUTH_TOKEN\` secret is configured; open in local Demo Mode).

## 1. HTTP Routes

| Method | Route | Description |
| --- | --- | --- |
| GET | \`/\` | Swiss editorial 4-tab GEO Funnel & Audit Dashboard |
| GET | \`/api/health\` | Health status, demo/live mode, D1 binding, connector readiness |
| GET | \`/llms.txt\` | Concise AI-readable discovery index |
| GET | \`/llms-full.txt\` | Full API, MCP, D1 schema, and env reference |
| GET | \`/api/overview\` | KPI summary strip, daily trend, and connector status (\`?days=28\`) |
| GET | \`/api/funnel\` | Unified per-page GEO Funnel joining AI hits x audits x GSC/Bing (\`?days=28&limit=50\`) |
| GET | \`/api/insights\` | Quick Wins, Content Decay, Keyword Cannibalization, AI Blind Spots |
| GET | \`/api/crawlers\` | 14-bot 3-tier AI crawler breakdown & 2xx/4xx/5xx health |
| GET | \`/api/sync-status\` | Configured connectors and recent \`sync_runs\` records |
| POST | \`/api/sync\` | Trigger connector sync (\`{ "mode": "incremental" | "backfill", "sources": ["gsc","bing","cf-bots","audit"] }\`) |
| POST | \`/api/audit\` | Run live deterministic audit via \`@citedock/core\` (\`{ "url": "https://example.com", "purpose": "auto", "save": true }\`) |
| POST | \`/api/compare\` | Compare two public URLs (\`{ "yourUrl": "...", "competitorUrl": "..." }\`) |
| POST | \`/api/site-audit\` | Bounded multi-page site crawl (\`{ "url": "https://example.com", "maxPages": 5 }\`) |
| POST | \`/api/fix-kit\` | Generate llms.txt, robots.txt (2 presets), JSON-LD @graph, and <head> meta patch |
| POST | \`/api/cwv\` | Fetch Google PageSpeed Insights v5 + CrUX Core Web Vitals (\`{ "url": "...", "strategy": "mobile" | "desktop" }\`) |
| POST | \`/mcp\` | Remote Streamable HTTP MCP JSON-RPC 2.0 endpoint (8 tools) |

## 2. Remote MCP Server (\`POST ${baseUrl}/mcp\`)

Supported JSON-RPC 2.0 methods: \`initialize\`, \`notifications/initialized\`, \`ping\`, \`tools/list\`, \`tools/call\`.

### Tools

${REMOTE_MCP_TOOLS.map(
  (tool) => `#### \`${tool.name}\`
${tool.description}

\`\`\`json
${JSON.stringify(tool.inputSchema, null, 2)}
\`\`\``,
).join("\n\n")}

### Example MCP Client Configuration

\`\`\`json
{
  "mcpServers": {
    "citedock-remote": {
      "url": "${baseUrl}/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_AUTH_TOKEN"
      }
    }
  }
}
\`\`\`

## 3. D1 SQLite Schema (\`migrations/0001_init.sql\`)

- \`properties\`: tracked sites (\`id, domain, site_url, default_lang, created_at\`)
- \`daily_search_metrics\`: idempotent GSC + Bing metrics (\`UNIQUE(property_id, source, date, page_url, query)\`) storing history beyond GSC's 16-month limit
- \`ai_crawler_hits\`: daily Cloudflare GraphQL AI crawler counts across all 14 bots (\`search | agent | training\`) with \`status_2xx\` and \`status_4xx_5xx\`
- \`page_audits\`: historical deterministic GEO/SEO/2027 readiness audit snapshots + \`result_json\`
- \`sync_runs\`: audit trail of scheduled and manual connector syncs

## 4. Environment Variables & Secrets

- \`APP_URL\`: Public URL of your Worker (e.g. \`https://citedock.example.com\`)
- \`DEMO_MODE\`: \`"true"\` (default in local dev; serves realistic sample data when D1 has no synced rows) or \`"false"\`
- \`AUTH_TOKEN\`: Secret Bearer token protecting \`/mcp\` and private \`/api/*\` routes
- \`DEFAULT_SITE_URL\`: Optional site origin to auto-audit on scheduled Cron runs
- \`GSC_SITE_URL\`, \`GSC_CLIENT_EMAIL\`, \`GSC_PRIVATE_KEY\`: Google Search Console pure Web-Crypto RS256 Service Account credentials
- \`BING_SITE_URL\`, \`BING_API_KEY\`: Bing Webmaster Tools API credentials
- \`CF_ZONE_ID\`, \`CF_API_TOKEN\`: Cloudflare Zone Analytics credentials for 14-bot AI crawler tracking
- \`GOOGLE_PAGESPEED_API_KEY\`: Optional Google PageSpeed Insights v5 API key
`;
}
