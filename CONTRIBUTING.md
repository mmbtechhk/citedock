# Contributing to CiteDock

Thank you for contributing to **CiteDock**! CiteDock is an MIT-licensed, open-source SEO + GEO toolkit and self-hosted Cloudflare Workers + D1 search analytics platform.

## Prerequisites

- **Node.js 22+** (see `.node-version`)
- **pnpm 11+** (`corepack enable` or `npm install -g pnpm`)

## Repository Layout

```text
citedock/
├── packages/
│   ├── core/          # @citedock/core (universal) + @citedock/core/node (Node 22 adapter)
│   ├── cli/           # citedock CLI binary
│   └── mcp/           # @citedock/mcp stdio MCP server
├── apps/
│   └── cloudflare/    # Self-hosted Cloudflare Worker + D1 + Cron + Remote /mcp + Dashboard
├── docs/              # Documentation, deploy runbook, llms.txt, llms-full.txt, brand SVGs
└── .github/           # CI workflow and reusable citedock-audit GitHub Action
```

## Local Setup & Verification

```bash
git clone https://github.com/mmbtechhk/citedock.git
cd citedock
pnpm install

# Build all packages
pnpm build

# Run TypeScript type checks across the workspace
pnpm typecheck

# Run all Vitest test suites
pnpm test
```

## Architectural Guardrails

Please keep these core invariants intact in every pull request:

1. **Universal Runtime Purity (`@citedock/core`):**
   The root `@citedock/core` entry must work identically in **Node.js 22** and **Cloudflare Workers**. Never import `node:*` built-ins or rely on Node `Buffer` in the universal bundle. Node-only capabilities (DNS pinning, Headless Chrome CDP render-gap checks) belong exclusively in `packages/core/src/node.ts` (`@citedock/core/node`).
2. **Deterministic `$0 LLM` Audits:**
   All core audit, comparison, site-crawl, and Fix Kit rules must remain deterministic and offline-testable without requiring LLM API keys.
3. **SSRF Safety First:**
   Any new fetcher, crawler, connector, CLI command, MCP tool, or Worker route that accepts a URL must enforce `validatePublicUrl()` / `assertPublicUrl()`.
4. **Swiss Editorial UI Discipline:**
   The built-in Cloudflare Worker dashboard adheres to clean editorial typography and a high-contrast Swiss palette (`#FFFFFF`, `#242424`, `#555555`, `#D8D8D8`, `#294878`, `#F2E3D1`). Avoid decorative gradients, heavy frontend frameworks, or client-side bloat.
5. **Docs & AI Discovery Sync:**
   When adding or changing CLI flags, MCP tools, Worker routes, D1 migrations, or environment variables, update the corresponding files in `README.md`, `docs/`, `docs/llms.txt`, and `docs/llms-full.txt` in the same PR.

## Pull Request Checklist

- [ ] `pnpm build`, `pnpm typecheck`, and `pnpm test` all pass locally.
- [ ] Unit tests cover new audit rules, CLI flags, MCP tools, or Worker routes (including SSRF / edge cases).
- [ ] No personal credentials, API keys, or local machine paths appear in code, fixtures, or docs.
- [ ] Documentation (`README.md`, `docs/*`, `docs/llms-full.txt`) reflects any user-facing changes.

## License

By contributing to CiteDock, you agree that your contributions will be licensed under the [MIT License](LICENSE).
