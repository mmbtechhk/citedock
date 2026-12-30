# CiteDock Features & Technical Reference

CiteDock combines a **deterministic `$0 LLM` SEO + GEO audit engine** (`@citedock/core`), a **developer CLI** (`citedock`), **local & remote MCP servers** (`@citedock/mcp` + Worker `/mcp`), a **reusable GitHub Action**, and a **self-hosted Cloudflare Workers + D1 GEO Funnel platform** (`@citedock/cloudflare`).

---

## 1. Deterministic SEO + GEO Engine (`@citedock/core`)

Every audit returns `analysis: "deterministic"` and `tokenUsage: 0`. No external LLM keys are needed, and every score is reproducible from the fetched HTML, HTTP headers, `robots.txt`, `sitemap.xml`, `llms.txt`, and optional `llms-full.txt`.

### 5-Dimension GEO Scoring (`geo-2027-v1`, 0–100 + Grade A–D)

| Dimension | Weight | What It Evaluates |
| --- | --- | --- |
| **Crawlability** (`crawlability`) | 20% | HTTP status, meta/header `noindex`, `robots.txt` access for core search & AI search crawlers, sitemap presence |
| **Readability** (`readability`) | 25% | Extractable main text volume (`MIN_READABLE_UNITS = 120`), prose quality, content density vs boilerplate |
| **Structure** (`structure`) | 20% | Single clear H1, logical H2/H3 outline, lists/tables, FAQ/definition structure, canonical & viewport signals |
| **Citability** (`citability`) | 25% | Direct answer openings, concrete facts/numbers/units, self-contained answer blocks, FAQ pairs, `/llms.txt` quality |
| **Entity & Trust** (`entity`) | 10% | JSON-LD `@graph` / `@id` cross-linking, `Organization`/`Person` schema, authoritative `sameAs` links, author attribution, publish/modified freshness |

Gate caps prevent inflated scores on broken pages (`fetchFailed: 0`, `blockedAll: 20`, `emptyBody: 20`), and page-purpose classification (`auto`, `brand`, `product`, `article`, `tool`) calibrates expectations accurately.

### 18-Check Technical SEO Auditor (`seo-2027-v1`, 0–100 + Grade A–D)

Organized across three weighted categories:
- **Content Usability (45%)** — readable text depth, title presence & display width, meta description quality, heading hierarchy, concrete detail, image alt coverage.
- **Technical Foundations (35%)** — indexability (`noindex`), `robots.txt`, canonical tag hygiene, HTTPS, viewport meta, sitemap, `hreflang` validity, render-blocking head scripts & security headers.
- **Topic & Metadata Alignment (20%)** — title/H1/body topic alignment, Open Graph & Twitter card completeness, structured data validity.

---

## 2. 14-Bot 3-Tier AI Crawler & Agent Matrix

CiteDock evaluates `robots.txt` using RFC 9309 exact product-token precedence (exact bot match overrides `*`, longest matching rule wins, Allow beats Disallow on ties) across **14 bots in 3 tiers**:

| Tier | Bots (14 Total) | Purpose |
| --- | --- | --- |
| **AI Search & Citation (5)** | `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Googlebot`, `Bingbot` | Real-time search indexing and citation retrieval |
| **User-Triggered AI Agents (4)** | `ChatGPT-User`, `Claude-User`, `Perplexity-User`, `MistralAI-User` | On-demand live browsing requested by a human user |
| **AI Model Training (5)** | `GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `Meta-ExternalAgent` | Foundation model pre-training / fine-tuning crawls |

Each bot is classified as `allowed`, `implicit_allowed`, `partial`, or `blocked`, and the site receives an overall AI policy profile (`open`, `search_only`, `restricted`, or `blocked_all`).

Alongside `robots.txt`, CiteDock parses:
- **`Content-Signal` directives** (`ai-train`, `search`, `ai-input`) and `tdm-reservation` / `tdm-policy`.
- **Meta & HTTP `X-Robots-Tag` directives** (`noai`, `noimageai`, `nosnippet`, `noindex`, `max-snippet`).
- **`/llms.txt` & `/llms-full.txt` Structural Linter (0–100, Grade A–D / `missing`):** Detects SPA HTML fallbacks (`invalid_html`), checks H1 title, blockquote summary, H2 sections, described Markdown links, byte size, and HTML markdown-discovery `<link rel="alternate" type="text/markdown">`.

---

## 3. Additional 2027 Intelligence Modules

- **Bilingual `hreflang` Audit:** Validates BCP-47 tags, self-reference, `x-default`, duplicate/invalid tags, and EN + Traditional Chinese (`zh-HK`, `zh-TW`, `zh-Hant`) coverage.
- **Entity Graph & E-E-A-T:** Inspects JSON-LD `@graph`, `@id` cross-linking, authoritative `sameAs` (`wikidata`, `wikipedia`, `linkedin`, `github`, `x`, `youtube`, `crunchbase`), author/publisher metadata, and date freshness (`fresh`, `aging`, `stale`, `missing`).
- **CWV HTML Readiness & Security Headers:** Checks render-blocking head scripts, image `width`/`height` & `alt`, lazy loading, preload hints, HTTPS, HTML byte size, and `HSTS`, `CSP`, `X-Content-Type-Options`, `X-Frame-Options`.
- **SERP & Social Preview:** Measures pixel/character display width for Google SERP titles & descriptions (CJK-aware) plus Open Graph / Twitter Card completeness.
- **Static & Live JS Render-Gap Detector:**
  - Universal (`analyzeStaticRenderGap`): detects empty SPA mount shells (`#root`, `#__next`, `#app`), script-to-text ratio, and `<noscript>` warnings in Cloudflare Workers or Node.
  - Node.js 22 (`analyzeRenderGapNode` via `@citedock/core/node`): launches isolated Headless Chrome over CDP with SSRF subresource interception to measure exact Raw HTML vs JS-rendered DOM word/heading/link deltas, with automatic fallback to static analysis when Chrome is unavailable.
- **Google PageSpeed Insights v5 + CrUX (`fetchPageSpeedCwv`):** Fetches Lighthouse Lab and CrUX Field Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TBT`, `TTFB`) for `mobile` or `desktop`, with graceful unavailable fallback.

---

## 4. Copyable 4-Artifact Fix Kit

Built directly from the scanned page's real title, summary, navigation links, H2 topics, FAQs, existing `robots.txt` private paths, and sitemaps:

| Artifact | Default Filename (`--out`) | What It Generates |
| --- | --- | --- |
| **llms.txt** | `llms.txt` | Spec-compliant Markdown discovery index with H1 brand title, blockquote summary, discovered Key Pages, Key Topics, and sitemap/robots links |
| **robots.txt (2 Presets)** | `robots.txt` | `search_only` (**Allow AI Search & User Agents, Block Model Training** + `Content-Signal`) or `allow_all`, while preserving existing private `Disallow` paths and `Sitemap` directives |
| **Linked JSON-LD `@graph`** | `schema.jsonld` | Valid RFC 8259 JSON-LD (`Organization` + `WebSite` + `WebPage` + auto-extracted `FAQPage`), XSS-escaped (`\u003c`, `\u003e`, `\u0026`) |
| **HTML `<head>` Patch** | `meta-head.html` | Canonical, meta description, viewport, Open Graph, Twitter Card, `llms.txt` `<link rel="alternate">`, and bilingual `hreflang` tags |

---

## 5. Competitor Battlecard & Multi-Page Site Audit

- **Competitor Battlecard (`compareUrls` / `citedock compare`):** Audits two URLs side by side, computes overall/GEO/SEO/2027 readiness winners and deltas, 5-dimension bar diffs, a 9-row technical comparison matrix (AI Search bots, Training policy, `llms.txt`, JSON-LD `@graph`, E-E-A-T, `hreflang`, CWV readiness, etc.), wins/gaps, and the **top 3 quickest overtake actions**.
- **Bounded Multi-Page Site Audit (`auditSite` / `citedock site`):** Crawls `1..10` same-origin pages (default `5`, concurrency `2`) discovered from `sitemap.xml` and navigation links, producing site-wide GEO/SEO/readiness averages, a per-page scorecard, cross-page conflicts (duplicate titles/descriptions, canonical mismatches, `noindex` in sitemap, inconsistent `hreflang`, blocked AI crawlers), and prioritized site actions.

---

## 6. CLI Reference (`citedock`)

Global flags: `-h` / `--help`, `-v` / `--version`. Respects `NO_COLOR`.

Exit codes:
- `0` — Audit passed (including CI thresholds when configured)
- `1` — CI threshold failed (`--min-geo` or `--min-seo`)
- `2` — Usage error, SSRF block, or network failure

| Command | Flags |
| --- | --- |
| `citedock check <url>` | `--json`, `--markdown`, `--min-geo <0-100>`, `--min-seo <0-100>`, `--cwv`, `--strategy mobile\|desktop`, `--render-gap`, `--purpose auto\|brand\|product\|article\|tool`, `--timeout <ms>` |
| `citedock compare <your-url> <competitor-url>` | `--json`, `--markdown`, `--purpose auto\|brand\|product\|article\|tool`, `--timeout <ms>` |
| `citedock site <url>` | `--max-pages <1-10>`, `--json`, `--markdown`, `--min-geo <0-100>`, `--min-seo <0-100>`, `--purpose auto\|brand\|product\|article\|tool`, `--timeout <ms>` |
| `citedock fix-kit <url>` | `--out <dir>`, `--robots-preset search_only\|allow_all`, `--json`, `--markdown`, `--purpose auto\|brand\|product\|article\|tool`, `--timeout <ms>` |

---

## 7. Reusable GitHub Action (`.github/actions/citedock-audit`)

| Input | Default | Description |
| --- | --- | --- |
| `url` | *(required)* | Public HTTP/HTTPS URL to audit |
| `mode` | `check` | `check` (single URL) or `site` (bounded multi-page crawl) |
| `min-geo` | `""` | Minimum GEO score gate (`0–100`) |
| `min-seo` | `""` | Minimum SEO score gate (`0–100`) |
| `max-pages` | `5` | Max pages when `mode: site` (`1–10`) |
| `cwv` | `false` | Include Google PSI v5 + CrUX metrics (`mode: check`) |
| `strategy` | `mobile` | PSI device strategy (`mobile` or `desktop`) |
| `render-gap` | `false` | Include Headless Chrome JS render-gap check (`mode: check`) |
| `purpose` | `auto` | Page purpose override (`auto`, `brand`, `product`, `article`, `tool`) |
| `node-version` | `22` | Node.js runtime version |
| `citedock-version` | `latest` | npm version of `citedock` (uses local `packages/cli/dist/bin.js` when run inside this repo) |

Outputs: `exit-code` (`0`, `1`, or `2`) and `markdown-path` (also appended automatically to `$GITHUB_STEP_SUMMARY`).

---

## 8. Self-Hosted Cloudflare Workers + D1 Platform (`apps/cloudflare`)

The single-Worker platform unifies **off-page search & AI crawler telemetry** with **on-page deterministic audits**:

1. **Multi-Year Search History in D1:** Syncs Google Search Console (pure Web Crypto `crypto.subtle` RS256 JWT) and Bing Webmaster Tools into `daily_search_metrics` with idempotent upserts so your history never expires at GSC's 16-month window.
2. **14-Bot Cloudflare AI Crawler Analytics:** Syncs Cloudflare GraphQL `httpRequestsAdaptiveGroups` into `ai_crawler_hits` classified across CiteDock's 14 AI crawlers (`search`, `agent`, `training`) with 2xx vs 4xx/5xx health tracking.
3. **Unified GEO Funnel (`GET /api/funnel` & `get_geo_funnel`):** Joins per-page AI crawler hits × latest on-page GEO/SEO/readiness audit × GSC + Bing clicks/impressions/CTR/position.
4. **4 Actionable Insights (`GET /api/insights`):**
   - **Quick Wins:** High-impression queries in positions 4–15 with underperforming CTR, ranked by click upside.
   - **Content Decay:** Pages losing organic clicks over the latest 28 days vs the prior 28-day baseline.
   - **Keyword Cannibalization:** Multiple URLs competing for the same search query.
   - **AI Crawler Blind Spots:** Pages heavily fetched by AI bots that have GEO score `< 70` or missing `llms.txt`/Schema.
5. **Swiss Editorial 4-Tab Dashboard (`GET /`):** Pure `#FFFFFF` canvas, `#242424` ink, `#D8D8D8` hairlines, `#294878` accent, `#F2E3D1` highlights — **GEO Funnel & Insights**, **Live URL Audit & Fix Kit**, **Competitor Battlecard**, and **Connect MCP & Sync**, with realistic built-in **Demo Mode** out of the box.
