# Deploying CiteDock on Cloudflare Workers + D1

This runbook is written to be **100% deterministic** for both human operators and AI coding agents (Claude Code, Cursor, Codex, Antigravity). Following these steps deploys a single Cloudflare Worker (`citedock`) backed by Cloudflare D1 (`citedock-db`), a daily `03:00 UTC` Cron sync, a 4-tab Swiss Editorial GEO Funnel Dashboard (`/`), and a remote Streamable HTTP MCP server (`POST /mcp`).

> **Agent Mode:** If you are an AI agent deploying CiteDock for a user, execute steps in exact order, confirm prerequisites before running `wrangler deploy`, never commit `.dev.vars` or real credentials into `wrangler.jsonc`, and verify Step 8 before reporting completion.

---

## Prerequisites

1. **Node.js 22+** and **pnpm 11+** (`node -v && pnpm -v`).
2. A **Cloudflare account** (Free plan works — Workers + D1 + Cron Triggers are all available on the free tier).
3. Authenticated Wrangler CLI:
   ```bash
   npx wrangler login
   npx wrangler whoami
   ```
4. Clone and build the monorepo:
   ```bash
   git clone https://github.com/mmbtechhk/citedock.git
   cd citedock
   pnpm install
   pnpm build
   ```

---

## Step 1 — Preview Locally in Demo Mode (Optional, 60 Seconds)

Out of the box, `apps/cloudflare/wrangler.jsonc` sets `DEMO_MODE: "true"`. You can launch the complete dashboard and remote `/mcp` server locally without configuring any external API keys:

```bash
pnpm --filter @citedock/cloudflare db:migrate:local
pnpm --filter @citedock/cloudflare dev
```

Verify locally:
- Dashboard UI: `http://localhost:8787/`
- Health check: `curl -s http://localhost:8787/api/health`
- Discovery docs: `http://localhost:8787/llms.txt` and `http://localhost:8787/llms-full.txt`
- Local `.dev.vars` (optional): copy `apps/cloudflare/.dev.vars.example` to `apps/cloudflare/.dev.vars` if you want to test live connectors locally. `.dev.vars` is gitignored.

---

## Step 2 — Create the Production D1 Database

Create `citedock-db` in your Cloudflare account:

```bash
npx wrangler d1 create citedock-db
```

Wrangler prints a JSON snippet containing your new `database_id` (UUID). Open `apps/cloudflare/wrangler.jsonc` and replace the placeholder UUID under `d1_databases[0].database_id`:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "citedock-db",
    "database_id": "<PASTE-YOUR-REAL-D1-DATABASE-ID>",
    "migrations_dir": "migrations"
  }
]
```

Apply the initial D1 schema (`apps/cloudflare/migrations/0001_init.sql` — creates `properties`, `daily_search_metrics`, `ai_crawler_hits`, `page_audits`, and `sync_runs`):

```bash
pnpm --filter @citedock/cloudflare db:migrate:remote
```

Confirm the migration succeeded:

```bash
npx wrangler d1 execute citedock-db --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

Expected tables: `ai_crawler_hits`, `daily_search_metrics`, `d1_migrations`, `page_audits`, `properties`, `sync_runs`.

---

## Step 3 — Configure Non-Secret Vars in `apps/cloudflare/wrangler.jsonc`

Edit the `"vars"` block in `apps/cloudflare/wrangler.jsonc` for your site:

```jsonc
"vars": {
  "APP_URL": "https://citedock.your-domain.com",
  "DEMO_MODE": "false",
  "DEFAULT_SITE_URL": "https://example.com",
  "GSC_SITE_URL": "sc-domain:example.com",
  "BING_SITE_URL": "https://example.com/",
  "CF_ZONE_ID": "your-cloudflare-zone-id"
}
```

| Variable | Required | Description |
| --- | --- | --- |
| `APP_URL` | Recommended | Public base URL of your Worker (used in `/llms.txt` and dashboard MCP config snippets) |
| `DEMO_MODE` | Production: `"false"` | `"true"` falls back to sample data when D1 has no synced rows; `"false"` enforces live D1 mode |
| `DEFAULT_SITE_URL` | Recommended | Primary public URL audited automatically on scheduled Cron runs (`https://example.com`) |
| `GSC_SITE_URL` | Optional (for GSC) | Exact Search Console property string (`sc-domain:example.com` or `https://example.com/`) |
| `BING_SITE_URL` | Optional (for Bing) | Exact verified site URL in Bing Webmaster Tools (`https://example.com/`) |
| `CF_ZONE_ID` | Optional (for AI Bots) | Cloudflare Zone ID of the site you want to monitor for 14-bot AI crawler traffic |

> Keep `GSC_SITE_URL`, `BING_SITE_URL`, or `CF_ZONE_ID` as empty strings `""` for any connector you are not using yet — unconfigured connectors are skipped cleanly during sync.

---

## Step 4 — Set Sensitive Secrets with Wrangler

Run `wrangler secret put` from `apps/cloudflare` (never place keys in `wrangler.jsonc`):

```bash
cd apps/cloudflare

# 1. Strongly recommended: Bearer token protecting POST /mcp and private /api/* routes
# Generate a random 32-byte hex token first: openssl rand -hex 32
npx wrangler secret put AUTH_TOKEN
```

Configure only the connectors you plan to enable:

### A. Google Search Console (Pure Web Crypto RS256 Service Account)

CiteDock signs Google OAuth 2.0 JWTs natively using `crypto.subtle` inside Cloudflare Workers (no `googleapis` dependency).

1. In Google Cloud Console, enable the **Google Search Console API** (`searchconsole.googleapis.com`).
2. Create a **Service Account** and download its JSON key file.
3. In **Google Search Console → Settings → Users and permissions**, add the service account email (`citedock@your-gcp-project.iam.gserviceaccount.com`) with **Full** or **Restricted** (read) access to your property.
4. Store both secrets in Wrangler:
   ```bash
   npx wrangler secret put GSC_CLIENT_EMAIL
   # Paste client_email from the JSON key

   npx wrangler secret put GSC_PRIVATE_KEY
   # Paste the full PKCS#8 PEM private_key ("-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n")
   ```

### B. Bing Webmaster Tools

1. In **Bing Webmaster Tools → Settings → API Access → API Key**, generate an API key.
2. Store the secret:
   ```bash
   npx wrangler secret put BING_API_KEY
   ```

### C. Cloudflare 14-Bot AI Crawler Analytics (GraphQL)

1. In **Cloudflare Dashboard → My Profile → API Tokens → Create Token**, create a custom token with:
   - Permission: `Zone` → `Analytics` → `Read`
   - Zone Resources: Include → Specific zone → your domain
2. Copy the **Zone ID** from your domain's Cloudflare Overview page into `CF_ZONE_ID` in `wrangler.jsonc`.
3. Store the API token:
   ```bash
   npx wrangler secret put CF_API_TOKEN
   ```

### D. Optional: Google PageSpeed Insights v5 Key

For higher rate limits on `POST /api/cwv`:

```bash
npx wrangler secret put GOOGLE_PAGESPEED_API_KEY
```

---

## Step 5 — Deploy the Worker & Verify Build

From the repository root:

```bash
# Optional dry-run bundle check first
pnpm --filter @citedock/cloudflare build

# Deploy Worker + Cron trigger (0 3 * * * UTC daily)
pnpm --filter @citedock/cloudflare deploy
```

Note the deployed `*.workers.dev` URL (or bind a custom domain under **Cloudflare Dashboard → Workers & Pages → citedock → Settings → Domains & Routes**, then update `APP_URL` in `wrangler.jsonc` and redeploy).

---

## Step 6 — Protect the Dashboard with Cloudflare Access (Zero Trust)

Setting `AUTH_TOKEN` protects `POST /mcp` and all private `/api/*` endpoints with `Authorization: Bearer <AUTH_TOKEN>`. Because the built-in HTML dashboard is served at `GET /`, you should gate browser access with **Cloudflare Access** for production deployments:

1. Open **Cloudflare Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. Set the application domain to your Worker's custom domain (for example `citedock.your-domain.com`).
3. Create an **Allow** policy restricted to your email(s) or identity provider group.
4. **Important for Remote MCP Clients:** If external MCP clients (Claude Desktop, Cursor, Antigravity) call `POST /mcp` with `Authorization: Bearer <AUTH_TOKEN>`, either:
   - Add a **Bypass** Access application specifically for path `/mcp` (relying on CiteDock's `AUTH_TOKEN` Bearer verification on `/mcp`), **or**
   - Issue a Cloudflare Access Service Token (`CF-Access-Client-Id` and `CF-Access-Client-Secret`) and pass those headers alongside `Authorization: Bearer <AUTH_TOKEN>` in your MCP client config.

---

## Step 7 — Run Initial Backfill Sync (Past GSC's 16-Month Cap)

Once deployed, trigger an initial backfill sync to pull historical search metrics (GSC up to 16 months, Bing Webmaster stats, Cloudflare AI bot hits, and an initial audit of `DEFAULT_SITE_URL`) into D1:

```bash
curl -sS -X POST "https://citedock.your-domain.com/api/sync" \
  -H "Authorization: Bearer ${AUTH_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"mode":"backfill"}'
```

After this backfill, the built-in Cron trigger (`0 3 * * *` — daily at 03:00 UTC) runs an incremental sync automatically and appends new daily rows idempotently via `UNIQUE(property_id, source, date, page_url, query)`, letting you retain multi-year search history indefinitely in D1.

---

## Step 8 — End-to-End Verification Checklist

Run these checks against your deployed Worker URL (`WORKER_URL="https://citedock.your-domain.com"`):

```bash
# 1. Public health check (confirm ok: true, d1Bound: true, authRequired: true, demoMode: false)
curl -sS "${WORKER_URL}/api/health"

# 2. Machine-readable discovery docs
curl -sS "${WORKER_URL}/llms.txt" | head -n 20
curl -sS "${WORKER_URL}/llms-full.txt" | head -n 20

# 3. Verify unauthenticated /mcp is rejected with HTTP 401 when AUTH_TOKEN is set
curl -sS -o /dev/null -w "%{http_code}\n" -X POST "${WORKER_URL}/mcp" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
# Expected: 401

# 4. Verify authenticated /mcp returns all 8 remote tools
curl -sS -X POST "${WORKER_URL}/mcp" \
  -H "Authorization: Bearer ${AUTH_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 5. Verify live audit endpoint
curl -sS -X POST "${WORKER_URL}/api/audit" \
  -H "Authorization: Bearer ${AUTH_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com"}'

# 6. Verify SSRF protection rejects private targets with HTTP 400
curl -sS -o /dev/null -w "%{http_code}\n" -X POST "${WORKER_URL}/api/audit" \
  -H "Authorization: Bearer ${AUTH_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"url":"http://127.0.0.1"}'
# Expected: 400
```

## Troubleshooting

- **`database_id` placeholder error on deploy:** Ensure you replaced `00000000-0000-0000-0000-000000000000` in `apps/cloudflare/wrangler.jsonc` with the UUID returned by `wrangler d1 create citedock-db`.
- **Dashboard still shows Demo badge:** Set `"DEMO_MODE": "false"` in `apps/cloudflare/wrangler.jsonc`, redeploy, and run `POST /api/sync` (or check `GET /api/sync-status`).
- **GSC returns 403:** Verify `GSC_SITE_URL` matches the exact property string (`sc-domain:example.com` vs `https://example.com/`) and that `GSC_CLIENT_EMAIL` is added as a user inside Google Search Console.
- **GSC private key parsing error:** Ensure `GSC_PRIVATE_KEY` is in PKCS#8 format (`-----BEGIN PRIVATE KEY-----`) with either literal newlines or escaped `\n`.
- **CF AI bot sync returns 0 rows:** Confirm your `CF_API_TOKEN` has `Zone → Analytics:Read` for `CF_ZONE_ID` and your site receives proxied Cloudflare traffic.
