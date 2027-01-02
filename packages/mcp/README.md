# @citedock/mcp

Model Context Protocol (MCP) stdio server for deterministic (`$0 LLM`) 2027 SEO + GEO auditing, 14-bot AI crawler inspection, Fix Kit generation, JS render-gap detection, and Core Web Vitals checks.

Requires Node.js 22+. Part of the open-source [CiteDock](https://github.com/mmbtechhk/citedock) toolkit.

## Quick Setup

### Claude Desktop, Cursor, or Antigravity

Add `@citedock/mcp` to your MCP configuration file:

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

### Claude Code

```bash
claude mcp add citedock -- npx -y @citedock/mcp
```

### CLI Binary

When installed globally (`npm install -g @citedock/mcp`), the server exposes the `citedock-mcp` binary:

```bash
citedock-mcp          # Start newline-delimited JSON-RPC 2.0 MCP server on stdin/stdout
citedock-mcp --help   # List exposed tools and usage
citedock-mcp --version
```

Supports MCP protocol versions `2025-03-26` and `2024-11-05` (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`).

## Exposed Tools (6 Read-Only Tools)

| Tool | Required Args | Optional Args | Description |
| --- | --- | --- | --- |
| `audit_url` | `url` | `purpose` (`auto\|brand\|product\|article\|tool`), `includeFixKit` (bool, default `true`), `probeLlmsFull` (bool, default `true`), `timeoutMs` (`1000-60000`) | Deterministic `$0 LLM` 2027 SEO + GEO audit, 14-bot AI crawler matrix, `/llms.txt` linter, entity E-E-A-T, `hreflang`, and static CSR risk |
| `compare_urls` | `yourUrl`, `competitorUrl` | `purpose`, `timeoutMs` (`1000-60000`) | Head-to-head GEO, SEO, and 2027 AI readiness competitor battlecard with top 3 quickest overtake actions |
| `audit_site` | `url` | `maxPages` (`1-10`, default `5`), `purpose`, `timeoutMs` (`1000-60000`) | Bounded multi-page same-origin crawl via `sitemap.xml` and navigation links, with cross-page conflict detection |
| `generate_fix_kit` | `url` | `robotsPreset` (`search_only\|allow_all`, default `search_only`), `purpose`, `timeoutMs` (`1000-60000`) | Generates tailored `llms.txt`, 2-preset `robots.txt`, XSS-safe JSON-LD `@graph` (`schema.jsonld`), and `<head>` meta + `hreflang` patch (`meta-head.html`) |
| `check_render_gap` | `url` | `force` (bool, bypass 15-min cache), `timeoutMs` (`1000-45000`) | Compares raw HTTP HTML against an isolated Headless Chrome DOM snapshot to detect AI bot JS rendering blind spots (falls back to static CSR analysis if Chrome is unavailable) |
| `check_cwv` | `url` | `strategy` (`mobile\|desktop`, default `mobile`), `force` (bool, bypass 30-min cache), `timeoutMs` (`1000-60000`) | Fetches Google PageSpeed Insights v5 Lighthouse Lab metrics and CrUX Field Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TBT`, `TTFB`) |

## Security

Every tool is annotated read-only (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`), validates strict JSON schemas, and enforces DNS-pinned public-internet SSRF protection via `@citedock/core/node` (blocking localhost, RFC 1918 private IPs, link-local / cloud metadata endpoints, and non-HTTP/HTTPS URLs).

## Programmatic Usage

```ts
import { createMcpServer, runStdioServer, MCP_TOOLS, executeMcpTool } from "@citedock/mcp";

const result = await executeMcpTool("audit_url", { url: "https://example.com" });
console.log(result.content[0]?.text);
```

## Remote Worker MCP (8 Tools)

Need your AI assistant to query private Google Search Console, Bing Webmaster Tools, and Cloudflare 14-bot AI crawler analytics stored in D1 alongside live audits? Deploy the self-hosted Cloudflare Worker remote `/mcp` endpoint documented in [`docs/mcp.md`](https://github.com/mmbtechhk/citedock/blob/main/docs/mcp.md).

## Related Packages

- [`@citedock/core`](https://www.npmjs.com/package/@citedock/core): Universal SEO + GEO audit engine for Node.js 22 and Cloudflare Workers.
- [`citedock`](https://www.npmjs.com/package/citedock): Command-line SEO + GEO auditor and Fix Kit generator.
- Full documentation: [github.com/mmbtechhk/citedock](https://github.com/mmbtechhk/citedock).

## License

MIT. See [LICENSE](https://github.com/mmbtechhk/citedock/blob/main/LICENSE).
