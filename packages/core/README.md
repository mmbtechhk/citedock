# @citedock/core

Deterministic, `$0 LLM` technical SEO and Generative Engine Optimization (GEO) audit engine for Node.js 22 and Cloudflare Workers.

Part of the open-source [CiteDock](https://github.com/mmbtechhk/citedock) toolkit.

## Features

- **Runtime-agnostic universal entry (`@citedock/core`):** Zero `node:*` built-in imports. Runs identically in Node.js 22 and Cloudflare Workers.
- **Node.js 22 adapter (`@citedock/core/node`):** DNS-pinned SSRF-safe fetch (`createNodeSafeFetch`, `resolvePublicHost`) and isolated Headless Chrome CDP render-gap analysis (`analyzeRenderGapNode`) with automatic static CSR fallback.
- **5-dimension GEO scoring & 18-check technical SEO audit:** `auditUrl` and `auditFromFetch` evaluate `crawlability`, `readability`, `structure`, `citability`, and `entity` with page-purpose calibration (`auto`, `brand`, `product`, `article`, `tool`).
- **14-bot 3-tier AI crawler matrix & `/llms.txt` linter:** RFC 9309 `robots.txt` precedence across 5 AI Search bots, 4 User-Triggered AI Agents, and 5 Model Training bots, plus `Content-Signal`, meta/HTTP robots directives, and `/llms.txt` + `/llms-full.txt` structural grading (`analyzeAiEcosystem`, `lintLlmsTxt`).
- **2027 SEO intelligence:** Bilingual `hreflang` validation, JSON-LD `@graph` / E-E-A-T freshness checks, CWV HTML readiness, security headers, and CJK-aware SERP/OG previews (`analyzeSeo2027`).
- **4-artifact Fix Kit (`buildFixKit`):** Generates tailored `llms.txt`, 2-preset `robots.txt` (`search_only` and `allow_all`), XSS-safe linked JSON-LD `@graph`, and `<head>` meta + `hreflang` patches.
- **Competitor comparison, site crawl, and CWV:** `compareUrls`, bounded multi-page `auditSite` (1 to 10 same-origin pages), `fetchPageSpeedCwv` (Google PSI v5 + CrUX), and `analyzeStaticRenderGap`.
- **SSRF protection built in:** Blocks localhost, private IPv4/IPv6 ranges, link-local / cloud metadata endpoints, and non-HTTP/HTTPS schemes (`assertPublicUrl`, `validatePublicUrl`, `safeFetch`).

## Installation

```bash
npm install @citedock/core
```

## Quick Start

### Universal (Cloudflare Workers or Node.js 22)

```ts
import { auditUrl, compareUrls, auditSite } from "@citedock/core";

const report = await auditUrl("https://example.com");

console.log({
  overall: report.overallScore,
  geo: report.geo.score,
  seo: report.seo.score,
  policy: report.intelligence.aiEcosystem.summary.policyProfile,
  llmsTxt: report.intelligence.aiEcosystem.llmsTxt.status,
});

const comparison = await compareUrls("https://yoursite.com", "https://competitor.com");
console.log(comparison.winner.overall, comparison.quickestOvertake);

const site = await auditSite("https://example.com", { maxPages: 5 });
console.log(site.avgGeo, site.avgSeo, site.issues.length);
```

### Node.js 22 Enhanced Adapter (`@citedock/core/node`)

```ts
import { auditUrl, fetchPageSpeedCwv } from "@citedock/core";
import {
  analyzeRenderGapNode,
  createNodeSafeFetch,
  resolvePublicHost,
} from "@citedock/core/node";

const fetcher = createNodeSafeFetch();
const report = await auditUrl("https://example.com", { fetcher });
const renderGap = await analyzeRenderGapNode("https://example.com", { fetcher });
const cwv = await fetchPageSpeedCwv("https://example.com", "mobile", {
  resolveHost: resolvePublicHost,
});

console.log(report.overallGrade, renderGap.mode, renderGap.riskLevel, cwv.scores.performance);
```

## Exports

| Subpath | Runtime | Primary Exports |
| --- | --- | --- |
| `@citedock/core` | Node.js 22, Cloudflare Workers | `auditUrl`, `auditFromFetch`, `compareUrls`, `compareAuditReports`, `auditSite`, `buildFixKit`, `analyzeAiEcosystem`, `lintLlmsTxt`, `analyzeSeo2027`, `analyzeStaticRenderGap`, `fetchPageSpeedCwv`, `safeFetch`, `assertPublicUrl` |
| `@citedock/core/node` | Node.js 22+ | `createNodeSafeFetch`, `resolvePublicHost`, `analyzeRenderGapNode`, `renderWithIsolatedChrome`, `findChromeBinary`, `isAllowedBrowserRequest` |

## Related Packages

- [`citedock`](https://www.npmjs.com/package/citedock): Command-line SEO + GEO auditor, CI quality gate, and Fix Kit generator.
- [`@citedock/mcp`](https://www.npmjs.com/package/@citedock/mcp): Local stdio MCP server exposing 6 read-only audit tools.
- Full documentation, Cloudflare Workers + D1 self-hosted platform, and GitHub Action: [github.com/mmbtechhk/citedock](https://github.com/mmbtechhk/citedock).

## License

MIT. See [LICENSE](https://github.com/mmbtechhk/citedock/blob/main/LICENSE).
