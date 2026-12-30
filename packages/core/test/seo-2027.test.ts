import { describe, expect, it } from "vitest";
import {
  analyzeSeo2027,
  auditCwvReadiness,
  auditEntityGraph,
  auditHreflang,
  displayWidth,
  extractCitationSignals,
  extractSerpSocialPreview,
  isValidBcp47,
} from "../src/index.js";

describe("seo-2027: hreflang, entity graph, CWV readiness, SERP/social, citation signals", () => {
  it("validates BCP-47 tags and audits bilingual EN/CJK hreflang setups", () => {
    expect(isValidBcp47("en")).toBe(true);
    expect(isValidBcp47("zh-HK")).toBe(true);
    expect(isValidBcp47("zh-Hant-TW")).toBe(true);
    expect(isValidBcp47("x-default")).toBe(true);
    expect(isValidBcp47("zh_HK")).toBe(false);
    expect(isValidBcp47("hk")).toBe(false);
    expect(isValidBcp47("tw")).toBe(false);

    const completeHtml = `<!doctype html>
<html lang="en">
<head>
  <link rel="canonical" href="https://example.com/en/guide" />
  <link rel="alternate" hreflang="en" href="https://example.com/en/guide" />
  <link rel="alternate" hreflang="zh-HK" href="https://example.com/zh-hk/guide" />
  <link rel="alternate" hreflang="x-default" href="https://example.com/en/guide" />
</head>
</html>`;
    const complete = auditHreflang(completeHtml, "https://example.com/en/guide");
    expect(complete.status).toBe("complete");
    expect(complete.hasSelfReference).toBe(true);
    expect(complete.hasXDefault).toBe(true);
    expect(complete.bilingualCoverage.hasZhHk).toBe(true);
    expect(complete.bilingualCoverage.isBilingualEnCjk).toBe(true);

    const brokenHtml = `<html lang="en"><head>
      <link rel="alternate" hreflang="hk" href="https://example.com/hk" />
      <link rel="alternate" hreflang="en" href="https://example.com/en" />
      <link rel="alternate" hreflang="en" href="https://example.com/en-alt" />
    </head></html>`;
    const broken = auditHreflang(brokenHtml, "https://example.com/other");
    expect(broken.status).toBe("issues");
    expect(broken.invalidTags).toContain("hk");
    expect(broken.duplicateTags).toContain("en");
    expect(broken.hasSelfReference).toBe(false);
    expect(broken.hasXDefault).toBe(false);
  });

  it("audits JSON-LD @graph, @id cross-linking, authoritative sameAs, author, and freshness E-E-A-T", () => {
    const html = `<html><head>
      <meta name="author" content="Alex Chen" />
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            "@id": "https://example.com/#org",
            "name": "Example Labs",
            "logo": "https://example.com/logo.png",
            "sameAs": [
              "https://github.com/example-labs",
              "https://www.wikidata.org/wiki/Q42"
            ]
          },
          {
            "@type": "Article",
            "@id": "https://example.com/blog/geo#article",
            "headline": "2027 GEO Architecture",
            "publisher": { "@id": "https://example.com/#org" },
            "author": { "@type": "Person", "name": "Alex Chen", "url": "https://example.com/authors/alex" },
            "datePublished": "2026-08-01",
            "dateModified": "2026-11-15"
          }
        ]
      }
      </script>
      <script type="application/ld+json">{ invalid json </script>
    </head></html>`;

    const graph = auditEntityGraph(html, new Date("2026-12-29T00:00:00Z"));
    expect(graph.blockCount).toBe(2);
    expect(graph.validBlockCount).toBe(1);
    expect(graph.invalidBlockCount).toBe(1);
    expect(graph.hasGraph).toBe(true);
    expect(graph.hasIdCrossLinking).toBe(true);
    expect(graph.hasAuthoritativeSameAs).toBe(true);
    expect(graph.authoritativeSameAs.map((a) => a.platform).sort()).toEqual([
      "github",
      "wikidata",
    ]);
    expect(graph.author.source).toBe("both");
    expect(graph.author.hasUrl).toBe(true);
    expect(graph.publisher.hasLogo).toBe(true);
    expect(graph.freshness.status).toBe("fresh");
    expect(graph.eeatScore).toBe(100);
  });

  it("audits CWV HTML readiness, blocking scripts, unsized images, and security headers", () => {
    const clean = auditCwvReadiness({
      html: `<html><head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script src="/app.js" defer></script>
        <script type="module" src="/esm.js"></script>
        <link rel="preload" as="font" href="/font.woff2" />
      </head><body><img src="/hero.webp" width="1200" height="630" alt="Hero" /></body></html>`,
      finalUrl: "https://example.com/",
      securityHeaders: {
        strictTransportSecurity: "max-age=31536000",
        contentSecurityPolicy: "default-src 'self'; frame-ancestors 'none'",
        xContentTypeOptions: "nosniff",
        xFrameOptions: null,
      },
      redirectCount: 0,
    });
    expect(clean.renderBlockingHeadScripts).toBe(0);
    expect(clean.imagesMissingDimensions).toBe(0);
    expect(clean.hasFontPreload).toBe(true);
    expect(clean.securityHeaders.presentCount).toBe(4);
    expect(clean.readinessScore).toBe(100);

    const risky = auditCwvReadiness({
      html: `<html><head>
        <script src="/blocking1.js"></script>
        <script src="/blocking2.js"></script>
      </head><body><img src="/a.png" /><img src="/b.png" /></body></html>`,
      finalUrl: "http://example.com/",
      redirectCount: 3,
    });
    expect(risky.renderBlockingHeadScripts).toBe(2);
    expect(risky.imagesMissingDimensions).toBe(2);
    expect(risky.isHttps).toBe(false);
    expect(risky.readinessScore).toBeLessThan(20);
  });

  it("computes CJK-aware SERP displayWidth, Open Graph, Twitter Card, and citation signals", () => {
    expect(displayWidth("Hello")).toBe(5);
    expect(displayWidth("搜尋引擎優化")).toBe(12);

    const html = `<!doctype html>
<html lang="en">
<head>
  <title>CiteDock Open-Source SEO and GEO Toolkit</title>
  <meta name="description" content="CiteDock provides deterministic SEO checks, 14-bot AI crawler matrices, and ready-to-deploy Fix Kits for engineering teams." />
  <link rel="canonical" href="https://citedock.dev/docs" />
  <meta property="og:title" content="CiteDock Toolkit" />
  <meta property="og:description" content="Deterministic SEO and GEO auditing." />
  <meta property="og:image" content="https://citedock.dev/og.png" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://citedock.dev/docs" />
  <meta name="twitter:card" content="summary_large_image" />
</head>
<body>
  <main>
    <h1>CiteDock Open-Source SEO &amp; GEO Toolkit</h1>
    <p>CiteDock is an MIT-licensed toolkit that evaluates 14 AI crawlers and 18 technical SEO checks in under 500 ms with $0 LLM token cost.</p>
    <p>The deterministic engine supports Node.js 22 and Cloudflare Workers deployments across 10 pages per crawl with 99.9% uptime.</p>
    <p>Teams can generate ready-to-deploy robots.txt, llms.txt, and JSON-LD patches in 30 seconds for 100% reproducible CI checks.</p>
    <table>
      <tr><th>Bot Tier</th><th>Count</th></tr>
      <tr><td>AI Search</td><td>5 bots</td></tr>
      <tr><td>Training</td><td>5 bots</td></tr>
    </table>
    <ul>
      <li>Checks 5 AI search bots</li>
      <li>Checks 4 live user agents</li>
      <li>Checks 5 model training crawlers</li>
    </ul>
    <h2>How does CiteDock score GEO?</h2>
    <p>CiteDock evaluates crawlability, readability, structure, citability, and entity trust using deterministic HTML and robots.txt rules.</p>
    <details>
      <summary>Does CiteDock require an LLM API key?</summary>
      No, every check runs deterministically with zero external LLM calls or token fees.
    </details>
  </main>
</body>
</html>`;

    const preview = extractSerpSocialPreview(html, "https://citedock.dev/docs");
    expect(preview.serp.titleStatus).toBe("optimal");
    expect(preview.serp.descriptionStatus).toBe("optimal");
    expect(preview.openGraph.complete).toBe(true);
    expect(preview.twitterCard.complete).toBe(true);

    const signals = extractCitationSignals(html);
    expect(signals.directAnswerLeads).toBeGreaterThanOrEqual(3);
    expect(signals.numericFactsCount).toBeGreaterThanOrEqual(5);
    expect(signals.comparisonTableCount).toBe(1);
    expect(signals.listItemCount).toBe(3);
    expect(signals.faqPatternCount).toBeGreaterThanOrEqual(2);
    expect(signals.citabilitySignalScore).toBe(100);

    const combined = analyzeSeo2027({
      html,
      finalUrl: "https://citedock.dev/docs",
    });
    expect(combined.citationSignals.citabilitySignalScore).toBe(100);
    expect(combined.serpSocial.openGraph.complete).toBe(true);
  });
});
