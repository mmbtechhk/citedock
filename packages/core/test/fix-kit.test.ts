import { describe, expect, it } from "vitest";
import {
  buildAuditContext,
  buildFixKit,
  buildIntelligence,
  lintLlmsTxt,
  safeJsonLdStringify,
  type SiteFetch,
} from "../src/index.js";

function makeFetch(html: string, robotsText: string | null = null): SiteFetch {
  return {
    ok: true,
    status: 200,
    finalUrl: "https://acme.example/docs/getting-started",
    html,
    robotsText,
    robotsStatus: robotsText ? 200 : 404,
    llmsTxt: null,
    llmsTxtStatus: 404,
    llmsFullTxtPresent: false,
    sitemapPresent: true,
    xRobotsTag: null,
    securityHeaders: {
      strictTransportSecurity: null,
      contentSecurityPolicy: null,
      xContentTypeOptions: null,
      xFrameOptions: null,
    },
    markdownHeaderSupported: false,
    redirectChain: [],
    error: null,
  };
}

describe("fix-kit generator", () => {
  it("generates all 4 ready-to-deploy artifacts with XSS-safe JSON-LD and valid llms.txt", () => {
    const html = `<!doctype html>
<html lang="en">
<head>
  <title>Acme </script><script>alert(1)</script> Docs | Acme</title>
  <meta name="description" content="Complete developer documentation for Acme API endpoints, authentication tokens, and rate limits." />
  <meta property="og:site_name" content="Acme" />
  <meta property="og:image" content="https://acme.example/og.png" />
</head>
<body>
  <header>
    <nav>
      <a href="/docs/api">API Reference</a>
      <a href="/pricing">Pricing</a>
      <a href="/admin/secret">Admin</a>
      <a href="https://external.example/blog">External</a>
    </nav>
  </header>
  <main>
    <article>
      <h1>Getting Started with Acme API</h1>
      <p>Acme API enables developers to index 10,000 pages per minute with deterministic JSON responses and zero token overhead across 8 global regions.</p>
      <h2>Authentication Setup</h2>
      <p>Create an API key in the Acme dashboard, set the Authorization header, and verify your first request within 30 seconds using standard HTTP tools.</p>
      <h2>How do rate limits work?</h2>
      <p>Standard workspaces include 120 requests per minute with automatic burst buffering and clear Retry-After headers.</p>
    </article>
  </main>
</body>
</html>`;

    const existingRobots = `User-agent: *
Disallow: /internal-staging/
Disallow: /checkout/
Sitemap: https://acme.example/custom-sitemap.xml
`;

    const url = new URL("https://acme.example/docs/getting-started");
    const ctx = buildAuditContext(url, makeFetch(html, existingRobots), "article");
    const intel = buildIntelligence(ctx);
    const kit = buildFixKit(ctx, intel);

    expect(kit.version).toBe("fix-kit-v1");
    expect(kit.host).toBe("acme.example");
    expect(kit.detectedPurpose).toBe("article");

    // 1. llms.txt should pass our own linter cleanly and skip /admin/
    const linted = lintLlmsTxt(kit.artifacts.llmsTxt.code);
    expect(linted.status).toBe("valid");
    expect(linted.grade).toBe("A");
    expect(kit.artifacts.llmsTxt.code).toContain("https://acme.example/docs/api");
    expect(kit.artifacts.llmsTxt.code).not.toContain("/admin/secret");
    expect(kit.artifacts.llmsTxt.code).not.toContain("external.example");

    // 2. robots.txt presets: search_only vs allow_all + preserved rules & sitemap
    const robots = kit.artifacts.robotsTxt;
    expect(robots.defaultPreset).toBe("search_only");
    expect(robots.presets.search_only.code).toContain("User-agent: OAI-SearchBot");
    expect(robots.presets.search_only.code).toContain("User-agent: GPTBot");
    expect(robots.presets.search_only.code).toContain(
      "Content-Signal: search=yes, ai-input=yes, ai-train=no",
    );
    expect(robots.presets.search_only.code).toContain("Disallow: /internal-staging/");
    expect(robots.presets.search_only.code).toContain(
      "Sitemap: https://acme.example/custom-sitemap.xml",
    );
    expect(robots.presets.allow_all.code).toContain(
      "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
    );

    // 3. JSON-LD @graph must be valid JSON, XSS-escaped, and include Article + FAQPage
    expect(kit.artifacts.jsonLd.code).not.toContain("</script><script>");
    expect(kit.artifacts.jsonLd.rawJson).toBeDefined();
    const parsedGraph = JSON.parse(kit.artifacts.jsonLd.rawJson!) as {
      "@graph": { "@type": string }[];
    };
    const types = parsedGraph["@graph"].map((n) => n["@type"]);
    expect(types).toContain("Organization");
    expect(types).toContain("WebSite");
    expect(types).toContain("WebPage");
    expect(types).toContain("Article");
    expect(types).toContain("FAQPage");

    // 4. Meta head patch must escape HTML entities and include hreflang + llms discovery
    expect(kit.artifacts.metaHead.code).toContain('rel="canonical"');
    expect(kit.artifacts.metaHead.code).toContain('hreflang="x-default"');
    expect(kit.artifacts.metaHead.code).toContain("/llms.txt");
    expect(kit.artifacts.metaHead.code).not.toContain("<script>alert(1)</script>");
  });

  it("escapes dangerous sequences in safeJsonLdStringify while staying valid JSON", () => {
    const raw = safeJsonLdStringify({ text: "</script>&<img src=x>" });
    expect(raw).not.toContain("</script>");
    expect(raw).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(raw)).toEqual({ text: "</script>&<img src=x>" });
  });
});
