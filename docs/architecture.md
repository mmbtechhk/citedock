# CiteDock Architecture

CiteDock is a **TypeScript + pnpm monorepo** engineered around one core architectural boundary: a **100% runtime-agnostic audit engine (`@citedock/core`)** that runs identically inside **Node.js 22** and **Cloudflare Workers (`workerd`)** with zero `node:*` imports, paired with an isolated Node-only adapter (`@citedock/core/node`) for DNS IP pinning and Headless Chrome CDP render-gap inspection.

---

## System Overview

```mermaid
flowchart TD
    subgraph Core["Shared Audit Engine (packages/core)"]
        Universal["@citedock/core (Universal: Node 22 + Cloudflare Workers)"]
        NodeAdapter["@citedock/core/node (Node 22 Only: DNS Pinning + Headless Chrome CDP)"]
    end

    subgraph DevTools["Developer & Agent Interfaces"]
        CLI["packages/cli (citedock binary)"]
        LocalMCP["packages/mcp (@citedock/mcp stdio, 6 tools)"]
        GHAction[".github/actions/citedock-audit (Composite Action)"]
    end

    subgraph Edge["Self-Hosted Platform (apps/cloudflare)"]
        Worker["Cloudflare Worker (citedock, Web-Standard APIs)"]
        UI["Swiss Editorial 4-Tab Dashboard (GET /)"]
        RemoteMCP["Remote Streamable HTTP MCP (POST /mcp, 8 tools)"]
        Cron["Daily Cron Trigger (0 3 * * * UTC)"]
        D1[("Cloudflare D1 SQLite (citedock-db)")]
    end

    subgraph Connectors["Web-Crypto Native External Connectors"]
        GSC["Google Search Console (Web Crypto RS256 JWT)"]
        Bing["Bing Webmaster Tools API"]
        CFBots["Cloudflare GraphQL Analytics (14 AI Bots)"]
        PSI["Google PageSpeed Insights v5 + CrUX"]
    end

    CLI --> Universal
    CLI --> NodeAdapter
    LocalMCP --> Universal
    LocalMCP --> NodeAdapter
    GHAction --> CLI

    Worker --> Universal
    Worker --> UI
    Worker --> RemoteMCP
    Worker --> D1
    Cron --> Worker

    Worker --> GSC
    Worker --> Bing
    Worker --> CFBots
    Universal --> PSI
```

---

## Package Boundaries

| Package | Path | Runtime Target | Responsibilities |
| --- | --- | --- | --- |
| **`@citedock/core`** | `packages/core` (root export `.`) | Universal (Node 22 + Cloudflare Workers) | `auditUrl`, `auditFromFetch`, `compareUrls`, `compareAuditReports`, `auditSite`, `fetchPageSpeedCwv`, `analyzeStaticRenderGap`, `buildFixKit`, `analyzeAiEcosystem`, `lintLlmsTxt`, `parseContentSignals`, `analyzeSeo2027`, `validatePublicUrl`, `safeFetch`. Uses `node-html-parser` and standard Web APIs (`fetch`, `URL`, `AbortSignal`, `TextEncoder`) — **zero `node:*` imports, zero `Buffer`**. |
| **`@citedock/core/node`** | `packages/core` (subpath `./node`) | Node.js 22+ only | `createNodeSafeFetch` (DNS lookup + private-IP verification + socket IP pinning), `resolvePublicHost`, `analyzeRenderGapNode` (isolated Headless Chrome CDP DOM extraction with SSRF interception and static CSR fallback), `findChromeBinary`, `renderWithIsolatedChrome`. |
| **`citedock`** | `packages/cli` | Node.js 22+ | Zero-bloat CLI (`check`, `compare`, `site`, `fix-kit`), editorial terminal / JSON / Markdown formatters, `NO_COLOR` support, CI threshold exit codes (`0` / `1` / `2`), `--out <dir>` Fix Kit writer. |
| **`@citedock/mcp`** | `packages/mcp` | Node.js 22+ | Zero-dependency JSON-RPC 2.0 stdio MCP server (`citedock-mcp`, MCP `2025-03-26` & `2024-11-05`) exposing 6 read-only SSRF-protected tools. |
| **`@citedock/cloudflare`** | `apps/cloudflare` | Cloudflare Workers (`compatibility_date: 2025-04-01`, no `nodejs_compat`) | Single Worker (`citedock`) bundling D1 analytics, Web-Crypto RS256 GSC + Bing + Cloudflare GraphQL 14-bot connectors, GEO Funnel & 4 insight engines, Built-in Demo Mode, Swiss Editorial 4-tab UI, `/llms.txt` & `/llms-full.txt`, and Remote HTTP `/mcp` (8 tools). |

---

## Cloudflare D1 Schema (`apps/cloudflare/migrations/0001_init.sql`)

Five normalized SQLite tables power multi-year storage and cross-signal joins:

1. **`properties`** — Tracked domains (`domain` UNIQUE, `site_url`, `default_lang`, `created_at`).
2. **`daily_search_metrics`** — Per-day, per-page, per-query metrics from `gsc` or `bing` (`clicks`, `impressions`, `ctr`, `position`) with `UNIQUE(property_id, source, date, page_url, query)` for idempotent backfills past GSC's 16-month retention limit.
3. **`ai_crawler_hits`** — Daily per-page traffic across CiteDock's 14 AI bots (`bot_name`, `bot_category` in `search|agent|training`, `requests`, `status_2xx`, `status_4xx_5xx`) with `UNIQUE(property_id, date, page_url, bot_name)`.
4. **`page_audits`** — Timestamped deterministic SEO + GEO audit snapshots (`geo_score`, `geo_grade`, `seo_score`, `seo_grade`, `readiness_score`, `llms_txt_status`, `ai_search_allowed`, `result_json`).
5. **`sync_runs`** — Audit trail of manual and scheduled Cron sync executions (`source`, `started_at`, `finished_at`, `status`, `rows_written`, `error`).

---

## Cloudflare Worker Route Map (`apps/cloudflare/src/index.ts`)

| Route | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/` | `GET` | Public (gate via Cloudflare Access in prod) | Built-in 4-tab Swiss Editorial GEO Funnel & Live Auditor Dashboard |
| `/api/health` | `GET` | Public | Runtime health, active mode (`live` vs `demo`), D1 binding, connector status |
| `/llms.txt` | `GET` | Public | Dynamic machine-readable summary for this Worker instance |
| `/llms-full.txt` | `GET` | Public | Complete Worker API, route, and remote MCP reference |
| `/mcp` | `POST` (`OPTIONS` CORS, `GET` 405) | Bearer `AUTH_TOKEN` (if set) | Remote Streamable HTTP MCP JSON-RPC 2.0 endpoint (8 tools) |
| `/api/overview` | `GET` | Bearer `AUTH_TOKEN` (if set) | KPI strip & summary (`?days=28&mode=demo`) |
| `/api/funnel` | `GET` | Bearer `AUTH_TOKEN` (if set) | Unified per-page GEO Funnel (`?days=28&limit=50`) |
| `/api/insights` | `GET` | Bearer `AUTH_TOKEN` (if set) | `quickWins`, `contentDecay`, `cannibalization`, `aiBlindSpots` (`?days=28`) |
| `/api/crawlers` | `GET` | Bearer `AUTH_TOKEN` (if set) | 14-bot 3-tier traffic & 2xx/4xx/5xx health (`?days=28`) |
| `/api/sync-status` | `GET` | Bearer `AUTH_TOKEN` (if set) | Recent `sync_runs` history (`?limit=20`) |
| `/api/sync` | `POST` | Bearer `AUTH_TOKEN` (if set) | Trigger `incremental` or `backfill` sync (`sources`: `gsc`, `bing`, `cf-bots`, `audit`) |
| `/api/audit` | `POST` | Bearer `AUTH_TOKEN` (if set) | Run live `auditUrl` (`{ url, purpose?, save? }`) |
| `/api/compare` | `POST` | Bearer `AUTH_TOKEN` (if set) | Run live `compareUrls` (`{ yourUrl, competitorUrl }`) |
| `/api/site-audit` | `POST` | Bearer `AUTH_TOKEN` (if set) | Run bounded `auditSite` (`{ url, maxPages? }`) |
| `/api/fix-kit` | `POST` | Bearer `AUTH_TOKEN` (if set) | Generate Fix Kit (`{ url, robotsPreset? }`) |
| `/api/cwv` | `POST` | Bearer `AUTH_TOKEN` (if set) | Fetch Google PSI v5 + CrUX (`{ url, strategy? }`) |

---

## Security & Trust Boundaries

- **Universal SSRF Defense:** `validatePublicUrl()` / `assertPublicUrl()` runs before every outbound fetch and every redirect hop, rejecting localhost, private IPv4/IPv6 ranges, cloud metadata (`169.254.169.254`), `.local`/`.internal`, embedded URL credentials, and non-`http:`/`https:` schemes.
- **Node.js DNS Pinning & Browser Isolation:** `@citedock/core/node` resolves hostnames before connecting, verifies public IPs, and intercepts subresource requests inside isolated Headless Chrome sessions.
- **Zero-Dependency Worker Cryptography:** `apps/cloudflare/src/connectors/gsc.ts` signs RS256 Google Service Account JWTs directly with Web Crypto `crypto.subtle`, keeping the Worker bundle lean (`~202 KiB` gzip) and free of Node polyfills.
- **XSS-Safe Artifact Serialization:** Generated JSON-LD escapes `<`, `>`, `&`, `U+2028`, and `U+2029` while preserving strict RFC 8259 JSON validity.
