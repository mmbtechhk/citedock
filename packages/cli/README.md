# citedock

Command-line deterministic (`$0 LLM`) 2027 SEO + GEO auditor, 14-bot AI crawler checker, competitor battlecard, bounded multi-page site crawler, and Fix Kit generator.

Requires Node.js 22+. Part of the open-source [CiteDock](https://github.com/mmbtechhk/citedock) toolkit.

## Quick Start

```bash
# Run a full deterministic SEO + GEO audit
npx citedock check https://example.com

# Enforce CI score gates and output GitHub-Flavored Markdown
npx citedock check https://example.com --min-geo 75 --min-seo 80 --markdown

# Include PageSpeed Insights Core Web Vitals and Headless Chrome JS render-gap check
npx citedock check https://example.com --cwv --strategy mobile --render-gap --json

# Head-to-head competitor battlecard with top 3 quickest overtake actions
npx citedock compare https://yoursite.com https://competitor.com

# Bounded multi-page site crawl (1-10 pages, default 5) with cross-page conflict detection
npx citedock site https://example.com --max-pages 5 --min-geo 75

# Write tailored llms.txt, robots.txt, schema.jsonld, and meta-head.html to disk
npx citedock fix-kit https://example.com --robots-preset search_only --out ./citedock-fixes
```

Or install globally:

```bash
npm install -g citedock
citedock --version
```

## Commands & Options

Global options: `-h`, `--help` (or `citedock <command> --help`), `-v`, `--version`. Respects `NO_COLOR`.

| Command | Options | Description |
| --- | --- | --- |
| `citedock check <url>` | `--json`, `--markdown`, `--min-geo <0-100>`, `--min-seo <0-100>`, `--cwv`, `--strategy <mobile\|desktop>`, `--render-gap`, `--purpose <auto\|brand\|product\|article\|tool>`, `--timeout <ms>` | Full deterministic 2027 SEO + GEO audit, 14-bot AI crawler matrix, `/llms.txt` linter, entity E-E-A-T, `hreflang`, and optional CWV / render-gap checks |
| `citedock compare <your-url> <competitor-url>` | `--json`, `--markdown`, `--purpose <type>`, `--timeout <ms>` | Side-by-side GEO, SEO, and 2027 AI readiness battlecard with top 3 overtake actions |
| `citedock site <url>` | `--max-pages <1-10>`, `--json`, `--markdown`, `--min-geo <0-100>`, `--min-seo <0-100>`, `--purpose <type>`, `--timeout <ms>` | Bounded same-origin crawl via `sitemap.xml` and navigation links, with cross-page conflict detection |
| `citedock fix-kit <url>` | `--out <dir>`, `--robots-preset <search_only\|allow_all>`, `--json`, `--markdown`, `--purpose <type>`, `--timeout <ms>` | Generates ready-to-deploy `llms.txt`, `robots.txt`, `schema.jsonld`, and `meta-head.html` |

## Exit Codes

- `0`: Audit completed and all configured CI thresholds passed.
- `1`: CI score gate failed (`--min-geo` or `--min-seo`).
- `2`: Usage error, SSRF validation block, or network failure.

## GitHub Actions CI Gate

Use the reusable composite action from the CiteDock repository to publish audit reports directly into `$GITHUB_STEP_SUMMARY`:

```yaml
- name: Run CiteDock SEO + GEO Audit
  uses: mmbtechhk/citedock/.github/actions/citedock-audit@main
  with:
    url: https://example.com
    mode: check
    min-geo: "75"
    min-seo: "80"
```

## Related Packages

- [`@citedock/core`](https://www.npmjs.com/package/@citedock/core): Universal SEO + GEO audit engine for Node.js 22 and Cloudflare Workers.
- [`@citedock/mcp`](https://www.npmjs.com/package/@citedock/mcp): Local stdio MCP server for Claude, Cursor, and Antigravity.
- Full documentation and self-hosted Cloudflare Workers + D1 GEO Funnel platform: [github.com/mmbtechhk/citedock](https://github.com/mmbtechhk/citedock).

## License

MIT. See [LICENSE](https://github.com/mmbtechhk/citedock/blob/main/LICENSE).
