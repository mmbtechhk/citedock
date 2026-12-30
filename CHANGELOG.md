# Changelog

All notable changes to **CiteDock** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-29

### Added

- **Core Engine (`@citedock/core` + `@citedock/core/node`):**
  - Runtime-agnostic deterministic (`$0 LLM`) 2027 SEO + GEO engine working identically in Node.js 22 and Cloudflare Workers.
  - 5-dimension GEO scoring (`crawlability`, `readability`, `structure`, `citability`, `entity`), 18-check technical SEO auditor, and page-purpose calibration (`auto`, `brand`, `product`, `article`, `tool`).
  - 14-bot 3-tier AI Crawler & Agent Matrix (5 AI Search, 4 User-Triggered Agents, 5 Model Training) with RFC 9309 `robots.txt` evaluation, `Content-Signal` & meta robots parsing, and structural `/llms.txt` + `/llms-full.txt` linter.
  - Bilingual `hreflang` audit (BCP-47 + `x-default` + EN/CJK coverage), JSON-LD `@graph` / E-E-A-T freshness inspection, CWV HTML readiness & security headers, and CJK-aware SERP/OG preview.
  - Copyable 4-artifact Fix Kit (`llms.txt`, 2-preset `robots.txt` [`search_only` / `allow_all`], XSS-safe linked JSON-LD `@graph`, `<head>` meta + `hreflang` patch).
  - Head-to-head competitor battlecard (`compareUrls`), bounded multi-page site crawl (`auditSite`, 1–10 pages), Google PageSpeed Insights v5 + CrUX fetcher (`fetchPageSpeedCwv`), and static + Node-isolated Headless Chrome CDP JS render-gap detector (`analyzeStaticRenderGap`, `analyzeRenderGapNode`).
  - Defense-in-depth SSRF protection (`validatePublicUrl`, redirect re-validation, Node.js DNS pre-resolution & socket IP pinning).
- **CLI (`citedock`):**
  - `check`, `compare`, `site`, and `fix-kit` commands with editorial terminal, `--markdown`, and `--json` outputs, `NO_COLOR` support, CI score gates (`--min-geo`, `--min-seo`), and `--out <dir>` Fix Kit writing.
- **Local Stdio MCP Server (`@citedock/mcp`):**
  - Zero-dependency JSON-RPC 2.0 stdio server (`citedock-mcp`, MCP `2025-03-26` & `2024-11-05`) exposing 6 read-only tools: `audit_url`, `compare_urls`, `audit_site`, `generate_fix_kit`, `check_render_gap`, `check_cwv`.
- **Self-Hosted Cloudflare Workers + D1 Platform (`apps/cloudflare`):**
  - Single Worker (`citedock`) + D1 SQLite schema (`0001_init.sql`: `properties`, `daily_search_metrics`, `ai_crawler_hits`, `page_audits`, `sync_runs`) + daily `0 3 * * *` Cron sync.
  - Web-Crypto-native RS256 Google Search Console connector (retaining history past GSC's 16-month cap), Bing Webmaster Tools connector, and Cloudflare GraphQL 14-bot AI crawler connector.
  - Unified per-page GEO Funnel & 4 actionable insight engines (`quickWins`, `contentDecay`, `cannibalization`, `aiBlindSpots`) with built-in Demo Mode.
  - Remote Streamable HTTP MCP endpoint (`POST /mcp`, optional `AUTH_TOKEN` Bearer guard) exposing 8 tools (4 live audit + 4 private D1 analytics).
  - Built-in 4-tab Swiss Editorial Dashboard (`/`), `/api/health`, `/llms.txt`, and `/llms-full.txt`.
- **GitHub CI & Reusable Action:**
  - `.github/workflows/ci.yml` workspace verification pipeline and `.github/actions/citedock-audit/action.yml` composite action with `$GITHUB_STEP_SUMMARY` reporting.
- **AI-Native Open-Source Documentation & Brand Identity:**
  - Light/dark Swiss geometric brand SVGs (`docs/brand/logo-on-light.svg`, `docs/brand/logo-on-dark.svg`), `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/deploy.md`, `docs/features.md`, `docs/mcp.md`, `docs/architecture.md`, `docs/llms.txt`, and `docs/llms-full.txt`.
