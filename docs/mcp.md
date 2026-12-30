# Connecting CiteDock via MCP (Model Context Protocol)

CiteDock ships **two** standards-compliant MCP servers supporting MCP protocol versions `2025-03-26` and `2024-11-05` (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`):

| Mode | Package / Endpoint | Transport | Tools | Best For |
| --- | --- | --- | --- | --- |
| **Local Stdio MCP** | `@citedock/mcp` (`citedock-mcp`) | stdio (JSON-RPC 2.0) | **6 tools** | Auditing any public site locally, generating Fix Kits, running live Headless Chrome render-gap checks & PSI CWV |
| **Remote Worker MCP** | `POST https://<your-worker>/mcp` | Streamable HTTP (JSON-RPC 2.0) | **8 tools** | Live audits **plus** querying your private D1 GEO Funnel, Quick Wins, 14-Bot AI Crawler traffic, and Content Decay |

All MCP tools enforce strict input validation and SSRF protection (blocking localhost, RFC 1918 private IPs, link-local / cloud metadata addresses, and non-HTTP/HTTPS URLs).

---

## Available Tools

### Local Stdio Server (`@citedock/mcp` — 6 Tools)

| Tool | Required Args | Optional Args | Description |
| --- | --- | --- | --- |
| `audit_url` | `url` | `purpose` (`auto\|brand\|product\|article\|tool`), `includeFixKit` (bool, default `true`), `probeLlmsFull` (bool, default `true`), `timeoutMs` (`1000..60000`) | Full deterministic `$0 LLM` 2027 SEO + GEO audit, 14-bot AI crawler matrix, `llms.txt` linter, entity E-E-A-T, `hreflang`, and static CSR risk |
| `compare_urls` | `yourUrl`, `competitorUrl` | `purpose`, `timeoutMs` (`1000..60000`) | Head-to-head SEO + GEO competitor battlecard with 5-dimension deltas, AI crawler diff, technical matrix, and top 3 quickest overtake actions |
| `audit_site` | `url` | `maxPages` (`1..10`, default `5`), `purpose`, `timeoutMs` (`1000..60000`) | Bounded same-origin multi-page crawl (`sitemap.xml` + nav discovery) with site averages, per-page scorecard, and cross-page conflicts |
| `generate_fix_kit` | `url` | `robotsPreset` (`search_only\|allow_all`, default `search_only`), `purpose`, `timeoutMs` (`1000..60000`) | Tailored `llms.txt`, 2-preset `robots.txt`, XSS-safe JSON-LD `@graph`, and `<head>` meta + `hreflang` patch |
| `check_render_gap` | `url` | `force` (bool, bypass 15-min cache), `timeoutMs` (`1000..45000`) | Raw HTTP HTML vs isolated Headless Chrome DOM AI Bot Blind-Spot Detector (auto-falls back to static CSR analysis if Chrome is absent) |
| `check_cwv` | `url` | `strategy` (`mobile\|desktop`, default `mobile`), `force` (bool, bypass 30-min cache), `timeoutMs` (`1000..60000`) | Google PageSpeed Insights v5 Lighthouse Lab + CrUX Field Core Web Vitals (LCP, INP, CLS, FCP, TBT, TTFB) |

### Remote Cloudflare Worker (`POST /mcp` — 8 Tools)

Protected by `Authorization: Bearer <AUTH_TOKEN>` whenever `AUTH_TOKEN` is set in Worker secrets (open in local `DEMO_MODE=true` dev).

| Tool | Args | Description |
| --- | --- | --- |
| `audit_url` | `url` (required), `purpose?`, `save?` (bool: persist summary to D1) | Deterministic 2027 SEO + GEO audit via `@citedock/core` |
| `compare_urls` | `yourUrl` (required), `competitorUrl` (required) | Head-to-head SEO + GEO battlecard & top 3 overtake actions |
| `audit_site` | `url` (required), `maxPages?` (`1..10`, default `5`) | Bounded multi-page crawl & cross-page conflict report |
| `generate_fix_kit` | `url` (required), `robotsPreset?` (`search_only\|allow_all`) | Tailored 4-artifact 2027 Fix Kit |
| `get_geo_funnel` | `days?` (`1..365`, default `28`), `limit?` (`1..100`, default `25`) | Unified per-page GEO Funnel from D1: AI crawler hits × on-page GEO/SEO/2027 score × GSC/Bing clicks, impressions, CTR & position |
| `get_quick_wins` | `days?` (`1..365`, default `28`), `minImpressions?` (`>=10`, default `200`), `limit?` (`1..50`, default `10`) | High-impression queries ranking in positions 4–15 with low CTR, ranked by click upside |
| `get_ai_crawler_activity` | `days?` (`1..365`, default `28`) | 14-bot AI crawler traffic breakdown from Cloudflare Analytics in D1, 2xx vs 4xx/5xx health, and AI blind-spot pages |
| `get_content_decay` | `minPriorClicks?` (`>=1`, default `15`), `minDropPercent?` (`>=5`, default `15`), `limit?` (`1..50`, default `10`) | Pages with organic click drops (recent 28d vs prior 28d) enriched with latest GEO score and AI crawler hits |

---

## Client Setup Recipes

### 1. Claude Desktop

Edit `claude_desktop_config.json`:
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

#### Local Stdio (`@citedock/mcp`)

```json
{
  "mcpServers": {
    "citedock": {
      "command": "npx",
      "args": ["-y", "@citedock/mcp"]
    }
  }
}
```

#### Local Monorepo Build (without publishing to npm)

```json
{
  "mcpServers": {
    "citedock": {
      "command": "node",
      "args": ["/path/to/citedock/packages/mcp/dist/bin.js"]
    }
  }
}
```

#### Remote Cloudflare Worker (`/mcp` via `mcp-remote` bridge)

```json
{
  "mcpServers": {
    "citedock-remote": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://citedock.your-domain.com/mcp",
        "--header",
        "Authorization: Bearer YOUR_AUTH_TOKEN"
      ]
    }
  }
}
```

---

### 2. Claude Code

#### Local Stdio

```bash
claude mcp add citedock -- npx -y @citedock/mcp
```

#### Remote Streamable HTTP (`/mcp`)

```bash
claude mcp add --transport http citedock-remote https://citedock.your-domain.com/mcp \
  --header "Authorization: Bearer YOUR_AUTH_TOKEN"
```

---

### 3. Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "citedock": {
      "command": "npx",
      "args": ["-y", "@citedock/mcp"]
    },
    "citedock-remote": {
      "url": "https://citedock.your-domain.com/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_AUTH_TOKEN"
      }
    }
  }
}
```

---

### 4. Antigravity

Open Antigravity's MCP configuration (`mcp_config.json`) and register either the local stdio server, the remote Worker `/mcp` server, or both:

```json
{
  "mcpServers": {
    "citedock": {
      "command": "npx",
      "args": ["-y", "@citedock/mcp"]
    },
    "citedock-remote": {
      "serverUrl": "https://citedock.your-domain.com/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_AUTH_TOKEN"
      }
    }
  }
}
```

---

## Smoke-Testing MCP Manually

### Test Local Stdio (`@citedock/mcp`)

```bash
printf '%s\n%s\n%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"smoke","version":"1.0"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"generate_fix_kit","arguments":{"url":"https://example.com","robotsPreset":"search_only"}}}' \
  | node packages/mcp/dist/bin.js
```

### Test Remote HTTP (`POST /mcp`)

```bash
curl -sS -X POST "https://citedock.your-domain.com/mcp" \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_geo_funnel","arguments":{"days":28,"limit":10}}}'
```

## Example Prompts Once Connected

- *"Run `audit_url` on `https://example.com` and summarize our 14-bot AI crawler posture and top 3 GEO gaps."*
- *"Use `compare_urls` to benchmark `https://yoursite.com` against `https://competitor.com`, then call `generate_fix_kit` with `robotsPreset: search_only` to draft ready-to-commit files."*
- *"Call `check_render_gap` on `https://example.com` to see if AI bots that skip JavaScript miss our main product copy."*
- *"Query `get_geo_funnel` and `get_ai_crawler_activity` on our CiteDock Worker and list the highest-traffic AI bot pages whose GEO score is below 70."*
- *"Call `get_quick_wins` and `get_content_decay` to build this week's prioritized SEO + GEO refresh list."*
