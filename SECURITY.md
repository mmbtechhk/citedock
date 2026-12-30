# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.1.x` | Yes       |

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately via **GitHub Security Advisories**:

- Open a private security advisory at `https://github.com/mmbtechhk/citedock/security/advisories/new` with steps to reproduce, affected package(s), and impact assessment.

We aim to acknowledge reports within 72 hours and provide a remediation timeline after triage.

## Security Architecture & Built-In Defenses

CiteDock audits arbitrary user-supplied URLs and can be self-hosted as a Cloudflare Worker with private search analytics credentials. The codebase enforces the following defense-in-depth invariants:

### 1. SSRF Protection (`@citedock/core` and `@citedock/core/node`)
- Every URL-accepting entrypoint validates targets through `validatePublicUrl()` / `assertPublicUrl()`.
- Only `http:` and `https:` schemes are accepted. Embedded credentials (`user:pass@host`) are rejected.
- Requests to `localhost`, loopback (`127.0.0.0/8`, `::1`), RFC 1918 private IPv4 ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local / cloud metadata addresses (`169.254.0.0/16`, `169.254.169.254`, `fe80::/10`), carrier-grade NAT (`100.64.0.0/10`), IPv6 ULA (`fc00::/7`), IPv4-mapped IPv6 addresses, and `.local` / `.internal` hostnames are blocked.
- Redirect hops are re-validated against the same SSRF policy before following.
- In Node.js (`@citedock/core/node`), `createNodeSafeFetch()` resolves DNS ahead of connecting, verifies every resolved IP is public, and pins the connection to prevent DNS-rebinding attacks.
- Isolated Headless Chrome render-gap audits (`analyzeRenderGapNode`) intercept subresource requests and block private/non-HTTP destinations.

### 2. Safe Output Serialization
- Generated JSON-LD blocks escape `<`, `>`, `&`, `U+2028`, and `U+2029` so untrusted page content cannot break out of `<script type="application/ld+json">` tags.
- Generated HTML `<head>` meta patches escape attribute values.

### 3. Deterministic Execution & Privacy
- `@citedock/core` performs strictly deterministic local analysis (`tokenUsage: 0`). It does not send your URLs or site content to third-party LLM providers.
- Optional Core Web Vitals checks (`--cwv` / `check_cwv`) call the Google PageSpeed Insights API only when explicitly invoked.

### 4. Hardening Self-Hosted Cloudflare Deployments
- Store all API keys and service-account secrets with `wrangler secret put` — never commit real credentials into `wrangler.jsonc` or `.dev.vars`.
- Set `AUTH_TOKEN` as a Cloudflare Worker secret in production so the remote `/mcp` endpoint and sensitive routes require `Authorization: Bearer <AUTH_TOKEN>`.
- Put the web dashboard behind **Cloudflare Access (Zero Trust)** for single-user or team authentication before connecting live Google Search Console, Bing Webmaster Tools, or Cloudflare Zone Analytics credentials.
- Turn `DEMO_MODE` off (`"false"`) in production deployments.
