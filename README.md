<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-on-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/brand/logo-on-light.svg" />
    <img alt="CiteDock" src="docs/brand/logo-on-light.svg" height="44" />
  </picture>
</p>

<p align="center">
  <strong>Your SEO &amp; GEO cockpit, self-hosted.</strong><br />
  Open-source technical SEO + GEO auditing, 14-bot AI crawler matrix, Fix Kit generator, MCP server, and Cloudflare Workers + D1 search analytics.
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-294878.svg" /></a>
  <a href=".node-version"><img alt="Node.js 22+" src="https://img.shields.io/badge/node-22%2B-242424.svg" /></a>
  <a href="docs/mcp.md"><img alt="MCP Ready" src="https://img.shields.io/badge/MCP-6%20Local%20%2B%208%20Remote-294878.svg" /></a>
  <a href="docs/deploy.md"><img alt="Cloudflare Workers + D1" src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-242424.svg" /></a>
</p>

---

> **Is it for you? Ask an AI; it reads the docs first:**
> [Ask Claude](https://claude.ai/new?q=Read%20https%3A%2F%2Fraw.githubusercontent.com%2Fmmbtechhk%2Fcitedock%2Fmain%2Fdocs%2Fllms-full.txt%20and%20help%20me%20decide%20whether%20CiteDock%20fits%20my%20SEO%20and%20GEO%20workflow.%20Summarize%20the%20CLI%2C%20MCP%20server%2C%20and%20Cloudflare%20Workers%20%2B%20D1%20setup.) · [Ask ChatGPT](https://chatgpt.com/?q=Read%20https%3A%2F%2Fraw.githubusercontent.com%2Fmmbtechhk%2Fcitedock%2Fmain%2Fdocs%2Fllms-full.txt%20and%20help%20me%20decide%20whether%20CiteDock%20fits%20my%20SEO%20and%20GEO%20workflow.%20Summarize%20the%20CLI%2C%20MCP%20server%2C%20and%20Cloudflare%20Workers%20%2B%20D1%20setup.) · [Read `docs/llms-full.txt`](docs/llms-full.txt)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/dashboard-light.png" />
    <img alt="CiteDock GEO Funnel Dashboard" src="docs/images/dashboard-light.png" width="100%" />
  </picture>
  <br />
  <em>Self-hosted GEO Funnel Dashboard on Cloudflare Workers + D1 (Light &amp; Dark themes, 30-day Demo Mode included).</em>
</p>

---

## Why CiteDock?

Modern search spans traditional engines (Google, Bing) **and** AI retrieval systems (ChatGPT Search, Claude Search, Perplexity, AI Overviews). Most tooling either hides behind opaque SaaS retainers, expires your Google Search Console data after 16 months, or ignores whether AI crawlers can even read your pages.

CiteDock puts the entire deterministic technical SEO + Generative Engine Optimization (GEO) stack under your control:

- **Deterministic `$0 LLM` Audit Engine (`@citedock/core`):** 5-dimension GEO scoring, 18 technical SEO checks, bilingual `hreflang` checks, JSON-LD `@graph` / E-E-A-T inspection, CWV readiness, and SSRF-safe fetching — runs identically in Node.js 22 and Cloudflare Workers with zero LLM token cost.
- **14-Bot 3-Tier AI Crawler Matrix:** Audits `robots.txt` (RFC 9309 precedence), `Content-Signal` directives, and meta/HTTP robots tags across 5 AI Search bots, 4 User-Triggered AI Agents, and 5 Model Training bots, plus a structural `/llms.txt` & `/llms-full.txt` linter.
- **Copyable 4-Artifact Fix Kit:** Generates ready-to-deploy `llms.txt`, 2-preset `robots.txt` (`search_only` vs `allow_all`), XSS-safe linked JSON-LD `@graph` (`schema.jsonld`), and `<head>` meta + `hreflang` patch (`meta-head.html`).
- **AI Bot JS Render-Gap & Core Web Vitals:** Compare raw HTML against isolated Headless Chrome DOM snapshots (`--render-gap`) and fetch Google PageSpeed Insights v5 + CrUX metrics (`--cwv`).
- **Unified GEO Funnel on Cloudflare Workers + D1:** Retain Google Search Console + Bing Webmaster history beyond 16 months in your own D1 database, join it with Cloudflare 14-bot AI crawler logs and on-page GEO/SEO scores, and surface **Quick Wins**, **Content Decay**, **Keyword Cannibalization**, and **AI Crawler Blind Spots** in a clean Swiss editorial dashboard.
- **MCP Native (Local & Remote):** Plug 6 local audit tools (`@citedock/mcp`) or 8 remote audit + private D1 analytics tools (`POST /mcp`) directly into Claude, Cursor, or Antigravity.

### Live URL Audit, 14-Bot Matrix & Fix Kit

<details>
<summary>Preview the full deterministic URL Audit, 14-Bot AI Crawler Matrix, and Deployable Fix Kit UI</summary>

<p align="center">
  <img alt="CiteDock Live URL Audit, 14-Bot AI Crawler Matrix, and Deployable Fix Kit" src="docs/images/live-audit-fixkit.png" width="100%" />
  <br />
  <em>Zero-LLM URL audit showing 5-dimension GEO scoring, <code>llms.txt</code> quality check, 14-bot access matrix, and copyable Fix Kit artifacts.</em>
</p>

</details>

---

## Quick Start

### Path 1 — Instant CLI (`npx citedock`)

Requires Node.js 22+.

```bash
# Full deterministic 2027 SEO + GEO audit (add --cwv or --render-gap when needed)
npx citedock check https://example.com

# Enforce CI score gates and emit Markdown or JSON
npx citedock check https://example.com --min-geo 75 --min-seo 80 --markdown

# Generate ready-to-deploy llms.txt, robots.txt, schema.jsonld, and meta-head.html
npx citedock fix-kit https://example.com --robots-preset search_only --out ./citedock-fixes

# Head-to-head competitor battlecard with top 3 quickest overtake actions
npx citedock compare https://yoursite.com https://competitor.com

# Bounded multi-page site crawl (1-10 pages, default 5) with cross-page conflict detection
npx citedock site https://example.com --max-pages 5
```

> Working from a local clone? Run `pnpm install && pnpm build`, then execute `node packages/cli/dist/bin.js check https://example.com`.

### Path 2 — Connect MCP to Claude, Cursor & Antigravity

Add CiteDock's local stdio MCP server (`@citedock/mcp`, 6 read-only tools) to Claude Desktop, Claude Code, Cursor, or Antigravity:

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

Once connected, ask your assistant to run `audit_url`, `compare_urls`, `audit_site`, `generate_fix_kit`, `check_render_gap`, or `check_cwv`.

Want your AI assistant to query your **private D1 search analytics, AI crawler hits, quick wins, and content decay** too? Connect the self-hosted Cloudflare Worker remote `/mcp` endpoint (8 tools). See [`docs/mcp.md`](docs/mcp.md) for copy-paste configs for every client.

### Path 3 — Self-Host on Cloudflare Workers + D1

#### Install with an AI agent

Paste this single prompt into Claude Code, Cursor, Codex, or Antigravity inside your cloned repo:

```text
Follow docs/deploy.md step by step to deploy CiteDock to my Cloudflare account with D1, daily Cron sync, Cloudflare Access, and my search analytics connectors. Verify /api/health, /llms.txt, and /mcp before finishing.
```

#### Or deploy manually in 5 commands

```bash
git clone https://github.com/mmbtechhk/citedock.git && cd citedock
pnpm install && pnpm build

# 1. Try the built-in Demo Mode locally (full 4-tab GEO Funnel Dashboard + /mcp in 10s)
pnpm --filter @citedock/cloudflare db:migrate:local
pnpm --filter @citedock/cloudflare dev

# 2. Provision production D1, paste database_id into apps/cloudflare/wrangler.jsonc, migrate & deploy
npx wrangler d1 create citedock-db
pnpm --filter @citedock/cloudflare db:migrate:remote
pnpm --filter @citedock/cloudflare deploy
```

Read the complete agent-runnable setup guide in [`docs/deploy.md`](docs/deploy.md) to connect Google Search Console (Web Crypto RS256 Service Account), Bing Webmaster Tools, Cloudflare AI Bot Analytics, `AUTH_TOKEN`, and Cloudflare Access.

---

## CI Quality Gates (GitHub Action)

Run CiteDock on every pull request or deployment with the reusable composite action at `.github/actions/citedock-audit`:

```yaml
- name: Run CiteDock SEO + GEO Audit
  uses: mmbtechhk/citedock/.github/actions/citedock-audit@main
  with:
    url: https://example.com
    mode: check          # check | site
    min-geo: "75"
    min-seo: "80"
    cwv: "false"
    render-gap: "false"
```

The action writes a formatted Markdown report straight into `$GITHUB_STEP_SUMMARY` and exits `1` if `--min-geo` or `--min-seo` thresholds fail.

---

## Scope: Open Source vs. Out of Scope by Design

CiteDock is intentionally focused, deterministic, and infrastructure-light so a single developer or team can run it forever on a Cloudflare free tier or in CI.

| Area | Included in CiteDock (MIT Open Source) | Out of Scope by Design |
| --- | --- | --- |
| **Technical SEO + GEO Auditing** | Deterministic 5-dimension GEO + 18-check SEO engine, 14-bot AI crawler matrix, `llms.txt` linter, entity/E-E-A-T, bilingual `hreflang`, Fix Kit, competitor battlecard, bounded site crawl | Generative AI rewriting or LLM-scored audits that require ongoing token spend |
| **Rendering & Speed** | Static CSR render-gap risk + optional local Headless Chrome CDP check (`@citedock/core/node`) + Google PSI v5 / CrUX fetcher | Distributed headless browser farm or 100k-page enterprise cloud crawler |
| **Search & Crawler Analytics** | Self-hosted Cloudflare Workers + D1 storage past GSC's 16-month cap, GSC + Bing + Cloudflare 14-bot GraphQL connectors, GEO Funnel, Quick Wins, Content Decay, Cannibalization, AI Blind Spots | Multi-tenant SaaS billing, RBAC workspaces, or managed cloud hosting |
| **AI Visibility Measurement** | Deterministic crawlability, structural citability, and actual server-side AI crawler traffic | **Scheduled multi-LLM prompt polling** (monitoring brand share-of-voice across ChatGPT, Claude, Perplexity & Gemini answers over time) and **Greater China proprietary media citation graphs** |
| **Agent Integration** | Local stdio MCP (`@citedock/mcp`, 6 tools) + Remote Streamable HTTP MCP (`/mcp`, 8 tools) + `llms.txt` / `llms-full.txt` | Managed enterprise connectors or white-glove consulting workflows |

---

## Sponsor

<p>
  <strong><a href="https://mmbtechhk.com">Citely Cloud</a></strong> — Managed multi-LLM brand visibility tracking across ChatGPT, Claude, Perplexity, and Gemini for Hong Kong &amp; Taiwan teams.
</p>

CiteDock's deterministic audit engine is extracted from the engineering powering Citely. If your team needs scheduled prompt-level brand monitoring, citation share-of-voice tracking, competitor answer benchmarking, or Greater China bilingual media intelligence without running your own infrastructure, explore **[Citely Cloud](https://mmbtechhk.com)**.

---

## Documentation

| Document | Purpose |
| --- | --- |
| [`docs/features.md`](docs/features.md) | Complete reference for GEO/SEO scoring, 14-bot matrix, Fix Kit, CLI flags, GitHub Action, and GEO Funnel insights |
| [`docs/mcp.md`](docs/mcp.md) | Copy-paste MCP configs for Claude Desktop, Claude Code, Cursor, and Antigravity (6 local + 8 remote tools) |
| [`docs/deploy.md`](docs/deploy.md) | Deterministic, AI-agent-runnable Cloudflare Workers + D1 + Cron + Access + GSC/Bing/CF setup guide |
| [`docs/architecture.md`](docs/architecture.md) | Monorepo package boundaries, Mermaid architecture diagram, D1 schema, and Worker API map |
| [`docs/llms.txt`](docs/llms.txt) / [`docs/llms-full.txt`](docs/llms-full.txt) | Machine-readable discovery index and full single-file AI reference |
| [`AGENTS.md`](AGENTS.md) | Coding-agent guide for contributing to this repository |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Local development workflow, architectural guardrails, and PR checklist |
| [`SECURITY.md`](SECURITY.md) | SSRF architecture, self-hosting hardening checklist, and vulnerability reporting |
| [`CHANGELOG.md`](CHANGELOG.md) | Release history |

## License

MIT — Copyright 2026 CiteDock Contributors. See [`LICENSE`](LICENSE).
