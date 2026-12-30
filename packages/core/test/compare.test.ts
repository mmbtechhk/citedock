import { describe, expect, it } from "vitest";
import {
  SsrfBlockedError,
  compareUrls,
  type FetchLike,
} from "../src/index.js";

const WEAK_HTML = `<!doctype html>
<html>
<head><title>Home</title></head>
<body><main><h1>Welcome</h1><p>Short tagline.</p></main></body>
</html>`;

const STRONG_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Rival Analytics — Real-Time Telemetry and Benchmarks</title>
  <meta name="description" content="Rival Analytics provides real-time telemetry with 99.95% uptime across 15 regions and transparent USD 29 per month pricing for teams." />
  <meta name="author" content="Rival Analytics Team" />
  <link rel="canonical" href="https://rival.example/" />
  <link rel="alternate" hreflang="en" href="https://rival.example/" />
  <link rel="alternate" hreflang="zh-HK" href="https://rival.example/zh-hk/" />
  <link rel="alternate" hreflang="x-default" href="https://rival.example/" />
  <meta property="og:title" content="Rival Analytics" />
  <meta property="og:description" content="Real-time telemetry platform." />
  <meta property="og:image" content="https://rival.example/og.png" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://rival.example/" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": "https://rival.example/#org", "name": "Rival Analytics", "sameAs": ["https://github.com/rival-analytics"] },
      { "@type": "WebSite", "@id": "https://rival.example/#site", "publisher": { "@id": "https://rival.example/#org" } }
    ]
  }
  </script>
</head>
<body>
  <main>
    <h1>Rival Analytics Real-Time Telemetry Platform</h1>
    <p>Rival Analytics is built for engineering teams who need sub-50 ms telemetry ingestion across 15 global edge locations with a 99.95% uptime SLA. Published by the Rival Analytics Team, our documentation covers ingestion limits and retention rules.</p>
    <h2>Transparent Pricing and Quotas</h2>
    <p>Starter workspaces cost USD 29 per month and include 500 GB of trace storage with 30 days retention. For example, teams running 20 microservices can filter traces by latency percentiles in 2 seconds without sampling loss.</p>
    <h2>How fast is Rival Analytics setup?</h2>
    <p>Install the SDK in 5 minutes and export OpenTelemetry spans directly to our EU or US regional collectors with automatic TLS encryption.</p>
    <p>See the <a href="https://opentelemetry.io/docs">official OpenTelemetry reference documentation</a> and <a href="https://benchmarks.example.org/telemetry">telemetry benchmark study</a>, or reach <a href="/contact">Contact</a> and <a href="/about">About</a>.</p>
  </main>
</body>
</html>`;

const STRONG_LLMS = `# Rival Analytics

> Real-time telemetry with 99.95% SLA across 15 regions.

## Docs

- [Getting Started](https://rival.example/docs): Setup guide.
- [Pricing](https://rival.example/pricing): Plans and quotas.

## Reference

- [API](https://rival.example/api): Ingestion endpoints.
`;

describe("compareUrls head-to-head battlecard", () => {
  it("computes 5-dimension deltas, 9-row matrix, wins/gaps, and top 3 overtake actions", async () => {
    const fetcher: FetchLike = async (input) => {
      const url = typeof input === "string" ? input : input.href;
      if (url.startsWith("https://yours.example")) {
        if (url.endsWith("/robots.txt")) {
          return new Response("User-agent: *\nDisallow: /\n", { status: 200 });
        }
        if (url.endsWith("/llms.txt") || url.endsWith("/sitemap.xml")) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response(WEAK_HTML, { status: 200 });
      }

      if (url.endsWith("/robots.txt")) {
        return new Response(
          "User-agent: GPTBot\nDisallow: /\nUser-agent: *\nAllow: /\n",
          { status: 200 },
        );
      }
      if (url.endsWith("/llms.txt")) {
        return new Response(STRONG_LLMS, { status: 200 });
      }
      if (url.endsWith("/sitemap.xml")) {
        return new Response(
          "<urlset><url><loc>https://rival.example/</loc></url></urlset>",
          { status: 200 },
        );
      }
      return new Response(STRONG_HTML, { status: 200 });
    };

    const result = await compareUrls(
      "https://yours.example/",
      "https://rival.example/",
      { fetcher, now: new Date("2026-12-29T00:00:00Z") },
    );

    expect(result.analysis).toBe("deterministic");
    expect(result.tokenUsage).toBe(0);
    expect(result.winner.overall).toBe("competitor");
    expect(result.winner.geo).toBe("competitor");
    expect(result.winner.seo).toBe("competitor");
    expect(result.winner.geoDelta).toBeLessThan(0);
    expect(result.dimensionDeltas).toHaveLength(5);
    expect(result.matrix).toHaveLength(9);
    expect(result.gaps.length).toBeGreaterThan(0);
    expect(result.quickestOvertake).toHaveLength(3);
    expect(result.quickestOvertake[0].rank).toBe(1);
    expect(result.quickestOvertake[0].id).toBe("unblock-ai-search-bots");
  });

  it("rejects private/internal URLs on either side", async () => {
    await expect(
      compareUrls("https://example.com", "http://127.0.0.1/"),
    ).rejects.toThrow(SsrfBlockedError);
  });
});
