import { describe, expect, it } from "vitest";
import {
  GEO_DIMENSION_IDS,
  auditFromFetch,
  auditUrl,
  safeFetch,
  type FetchLike,
  type SiteFetch,
} from "../src/index.js";

const STRONG_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Acme Cloud Storage — Architecture, SLA and Pricing Guide</title>
  <meta name="description" content="Acme Cloud Storage provides S3-compatible object storage with 99.99% uptime, 12 global regions, and predictable $0.015 per GB pricing for engineering teams." />
  <meta name="author" content="Acme Cloud Storage Engineering Team" />
  <link rel="canonical" href="https://acme-storage.example/guide" />
  <link rel="alternate" hreflang="en" href="https://acme-storage.example/guide" />
  <link rel="alternate" hreflang="zh-HK" href="https://acme-storage.example/zh-hk/guide" />
  <link rel="alternate" hreflang="x-default" href="https://acme-storage.example/guide" />
  <meta property="og:title" content="Acme Cloud Storage Architecture Guide" />
  <meta property="og:description" content="S3-compatible storage with 99.99% SLA and $0.015/GB pricing." />
  <meta property="og:image" content="https://acme-storage.example/og.png" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="https://acme-storage.example/guide" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": "https://acme-storage.example/#org",
        "name": "Acme Cloud Storage",
        "url": "https://acme-storage.example/",
        "logo": "https://acme-storage.example/logo.png",
        "sameAs": ["https://github.com/acme-storage"]
      },
      {
        "@type": "Article",
        "@id": "https://acme-storage.example/guide#article",
        "headline": "Acme Cloud Storage Architecture, SLA and Pricing Guide",
        "author": { "@type": "Person", "name": "Acme Cloud Storage Engineering Team" },
        "publisher": { "@id": "https://acme-storage.example/#org" },
        "datePublished": "2026-10-01",
        "dateModified": "2026-12-01"
      }
    ]
  }
  </script>
</head>
<body>
  <header>
    <nav>
      <a href="/about">About</a>
      <a href="/contact">Contact</a>
      <a href="/pricing">Pricing</a>
    </nav>
  </header>
  <main>
    <article>
      <h1>Acme Cloud Storage Architecture, SLA and Pricing Guide</h1>
      <p>Acme Cloud Storage is designed for engineering teams running high-throughput analytics pipelines across 12 global edge regions with a 99.99% contractual uptime SLA. Published by the Acme Cloud Storage Engineering Team, this guide details storage tiers, replication latency under 45 ms, and predictable billing.</p>
      <h2>Storage Tiers and Pricing Specifications</h2>
      <p>Standard buckets cost USD 0.015 per GB per month with zero egress fees for up to 500 GB of monthly transfer, while archive buckets reduce cold storage costs to USD 0.004 per GB for teams retaining logs for 365 days. For example, storing 10 TB of parquet files requires no minimum object size commitment.</p>
      <h2>Replication and Security Controls</h2>
      <p>Every object upload supports AES-256 server-side encryption and automatic erasure coding across 3 independent availability zones. Open the bucket console, select the target region, and configure lifecycle transitions in 3 minutes according to the official <a href="https://standards.example.org/s3-spec">S3 API reference documentation</a> and <a href="https://benchmarks.example.org/storage-2026">2026 independent storage benchmark study</a>.</p>
      <img src="/architecture.png" width="800" height="450" alt="Three-zone erasure coding replication diagram" />
      <p>Contact <a href="mailto:support@acme-storage.example">support@acme-storage.example</a> or visit our <a href="/contact">support desk</a> for enterprise quotas.</p>
    </article>
  </main>
</body>
</html>`;

const STRONG_ROBOTS = `User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
User-agent: PerplexityBot
User-agent: Googlebot
User-agent: Bingbot
Allow: /

User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /

User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Allow: /
Sitemap: https://acme-storage.example/sitemap.xml
`;

const STRONG_LLMS = `# Acme Cloud Storage

> S3-compatible object storage with 99.99% uptime SLA across 12 regions.

## Core Guides

- [Architecture Guide](https://acme-storage.example/guide): Replication, SLA, and pricing specifications.
- [Pricing](https://acme-storage.example/pricing): Per-GB rates and transfer allowances.

## Reference

- [API Docs](https://acme-storage.example/docs): S3-compatible REST endpoints and SDKs.
`;

function makeSiteFetch(overrides: Partial<SiteFetch> = {}): SiteFetch {
  return {
    ok: true,
    status: 200,
    finalUrl: "https://acme-storage.example/guide",
    html: STRONG_HTML,
    robotsText: STRONG_ROBOTS,
    robotsStatus: 200,
    llmsTxt: STRONG_LLMS,
    llmsTxtStatus: 200,
    llmsFullTxtPresent: false,
    sitemapPresent: true,
    sitemapXml:
      '<?xml version="1.0"?><urlset><url><loc>https://acme-storage.example/guide</loc></url></urlset>',
    xRobotsTag: null,
    securityHeaders: {
      strictTransportSecurity: "max-age=31536000",
      contentSecurityPolicy: "default-src 'self'",
      xContentTypeOptions: "nosniff",
      xFrameOptions: "DENY",
    },
    markdownHeaderSupported: false,
    redirectChain: [],
    error: null,
    ...overrides,
  };
}

describe("GEO & SEO deterministic scoring engine + auditUrl", () => {
  it("scores a well-structured SSR page with Grade A across GEO, SEO, and 2027 readiness", () => {
    const report = auditFromFetch(
      new URL("https://acme-storage.example/guide"),
      makeSiteFetch(),
      { now: new Date("2026-12-29T00:00:00Z") },
    );

    expect(report.analysis).toBe("deterministic");
    expect(report.tokenUsage).toBe(0);
    expect(Object.keys(report.geo.dimensions)).toEqual([...GEO_DIMENSION_IDS]);
    expect(report.geo.score).toBeGreaterThanOrEqual(90);
    expect(report.geo.grade).toBe("A");
    expect(report.seo.checks).toHaveLength(18);
    expect(report.seo.score).toBeGreaterThanOrEqual(85);
    expect(report.intelligence.readinessSummary.score).toBeGreaterThanOrEqual(78);
    expect(report.intelligence.readinessSummary.badge).toBe("ai_ready");
    expect(report.fixKit.artifacts.llmsTxt.code).toContain("# Acme Cloud Storage");
    expect(report.renderRisk.riskLevel).toBe("ssr_safe");
  });

  it("applies strict gates when all AI/search crawlers are blocked or HTML body is empty", () => {
    const blocked = auditFromFetch(
      new URL("https://acme-storage.example/guide"),
      makeSiteFetch({ robotsText: "User-agent: *\nDisallow: /\n" }),
    );
    expect(blocked.geo.score).toBeLessThanOrEqual(20);
    expect(blocked.geo.grade).toBe("D");
    expect(blocked.seo.score).toBeLessThanOrEqual(20);
    expect(blocked.intelligence.readinessSummary.badge).toBe("blocked");

    const emptySpa = auditFromFetch(
      new URL("https://spa.example/"),
      makeSiteFetch({
        finalUrl: "https://spa.example/",
        html: '<!doctype html><html><head><title>App</title></head><body><div id="root"></div><p>Loading workspace dashboard please wait a moment.</p><noscript>Please enable JavaScript</noscript></body></html>',
      }),
    );
    expect(emptySpa.geo.score).toBeLessThanOrEqual(20);
    expect(emptySpa.geo.caps.some((c) => c.code === "gate-empty-body")).toBe(true);
    expect(emptySpa.renderRisk.riskLevel).toBe("csr_blind_spot");
  });

  it("runs auditUrl end-to-end with an injectable Web-standard fetcher", async () => {
    const mockFetcher: FetchLike = async (input) => {
      const url = typeof input === "string" ? input : input.href;
      if (url.endsWith("/robots.txt")) {
        return new Response(STRONG_ROBOTS, { status: 200 });
      }
      if (url.endsWith("/llms.txt")) {
        return new Response(STRONG_LLMS, { status: 200 });
      }
      if (url.endsWith("/sitemap.xml")) {
        return new Response(
          '<urlset><url><loc>https://acme-storage.example/guide</loc></url></urlset>',
          { status: 200 },
        );
      }
      return new Response(STRONG_HTML, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "strict-transport-security": "max-age=31536000",
        },
      });
    };

    const report = await auditUrl("https://acme-storage.example/guide", {
      fetcher: mockFetcher,
      now: new Date("2026-12-29T00:00:00Z"),
    });
    expect(report.fetch.ok).toBe(true);
    expect(report.seo.checks).toHaveLength(18);
    expect(report.geo.score).toBeGreaterThanOrEqual(90);
  });

  it("blocks SSRF redirects to private or cloud-metadata IPs in safeFetch", async () => {
    const redirectToImds: FetchLike = async () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      });

    await expect(
      safeFetch("https://public-redirect.example/go", { fetcher: redirectToImds }),
    ).rejects.toThrow(/blocked host/i);
  });
});
