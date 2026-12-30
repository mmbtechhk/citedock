# AGENTS.md — Coding Agent Guide for CiteDock

This repository is **CiteDock**, an MIT-licensed TypeScript + pnpm monorepo for deterministic SEO + GEO auditing, MCP tooling, and a self-hosted Cloudflare Workers + D1 search analytics platform.

## Workspace Commands

Requires Node.js 22+ (`.node-version`) and `pnpm@11.17.0`.

```bash
pnpm install                                    # Install all workspace dependencies
pnpm build                                      # Build all packages & dry-run bundle Worker
pnpm typecheck                                  # TypeScript type-check every package
pnpm test                                       # Run all Vitest suites across the monorepo

# Targeted package commands
pnpm --filter @citedock/core test
pnpm --filter citedock test
pnpm --filter @citedock/mcp test
pnpm --filter @citedock/cloudflare test
pnpm --filter @citedock/cloudflare db:migrate:local
pnpm --filter @citedock/cloudflare dev
```

## Monorepo Map

- `packages/core` (`@citedock/core`):
  - `src/index.ts` -> universal entry (Node 22 + Cloudflare Workers)
  - `src/node.ts` -> Node.js 22 adapter (`@citedock/core/node`: DNS pinning + Headless Chrome CDP render-gap)
- `packages/cli` (`citedock`):
  - `src/bin.ts`, `src/args.ts`, `src/runner.ts`, `src/format.ts`
- `packages/mcp` (`@citedock/mcp`):
  - `src/bin.ts`, `src/server.ts`, `src/tools.ts` (6 stdio MCP tools)
- `apps/cloudflare` (`@citedock/cloudflare`):
  - `wrangler.jsonc`, `migrations/0001_init.sql`, `.dev.vars.example`
  - `src/index.ts`, `src/mcp-http.ts` (8 remote HTTP MCP tools), `src/db.ts`, `src/analytics.ts`, `src/demo.ts`, `src/ui.ts`, `src/auth.ts`, `src/llms-docs.ts`
  - `src/connectors/gsc.ts` (pure Web Crypto RS256), `bing.ts`, `cf-bots.ts`, `sync.ts`
- `.github/workflows/ci.yml` & `.github/actions/citedock-audit/action.yml`
- `docs/`: `deploy.md`, `features.md`, `mcp.md`, `architecture.md`, `llms.txt`, `llms-full.txt`, `brand/logo-on-light.svg`, `brand/logo-on-dark.svg`

## Non-Negotiable Invariants

1. **Universal Core Purity (`@citedock/core`):**
   - Never import `node:*` modules or use Node `Buffer` in any file reachable from `packages/core/src/index.ts`.
   - Keep `apps/cloudflare/wrangler.jsonc` free of `nodejs_compat` unless explicitly approved; `apps/cloudflare` must build cleanly with pure Web APIs.
   - Put Node-only logic (DNS pinning, Headless Chrome CDP) strictly in `packages/core/src/node.ts`.
2. **Deterministic `$0 LLM` Engine:**
   - Core audits must never require LLM API keys and must keep `analysis: "deterministic"` and `tokenUsage: 0`.
3. **SSRF Enforcement:**
   - Every URL accepted via CLI, MCP, or Worker HTTP endpoints must pass `validatePublicUrl()` / `assertPublicUrl()`. Maintain HTTP 400 rejection in the Worker and exit code `2` in the CLI for blocked URLs.
4. **Swiss Editorial Dashboard Discipline:**
   - `apps/cloudflare/src/ui.ts` uses pure `#FFFFFF` canvas, `#242424` ink, `#555555` muted text, `#D8D8D8` 1px borders, `#294878` slate-blue accent, and `#F2E3D1` highlights. Do not add purple AI gradients, neon cards, or heavy client-side frameworks.
5. **Privacy & Clean Open-Source Hygiene:**
   - Never commit real credentials, `.dev.vars`, personal email addresses, or local machine paths into code, fixtures, or docs.
6. **Keep AI-Native Docs Synchronized:**
   - If you change CLI flags, MCP tool names/schemas, Worker routes, D1 migrations, or env vars, update `README.md`, `docs/features.md`, `docs/mcp.md`, `docs/deploy.md`, `docs/architecture.md`, `docs/llms.txt`, and `docs/llms-full.txt` in the same change.
   - Note that `apps/cloudflare/src/llms-docs.ts` serves runtime `/llms.txt` and `/llms-full.txt` from the Worker; keep it aligned with `docs/llms-full.txt`.

## Verification Before Finishing Any Change

1. Run `pnpm build && pnpm typecheck && pnpm test` and confirm 0 errors.
2. When modifying CLI or MCP behavior, smoke-test the built binaries (`node packages/cli/dist/bin.js --help`, `node packages/mcp/dist/bin.js`).
3. When modifying `apps/cloudflare`, verify `pnpm --filter @citedock/cloudflare build` (Wrangler dry-run bundle) and test both Demo Mode and `AUTH_TOKEN`-protected paths.
