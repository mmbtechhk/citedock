import { beforeEach, describe, expect, it } from "vitest";
import {
  SsrfBlockedError,
  analyzeStaticRenderGap,
  computeRenderGapReport,
  type FetchLike,
} from "../src/index.js";
import {
  analyzeRenderGapNode,
  clearRenderGapCache,
  createNodeSafeFetch,
  isAllowedBrowserRequest,
  resolvePublicHost,
} from "../src/node.js";

const CSR_SHELL_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>Loading...</title>
  <script>${"const bundle = 'x';".repeat(400)}</script>
</head>
<body>
  <div id="root"></div>
  <noscript>You need to enable JavaScript to run this app.</noscript>
</body>
</html>`;

const RENDERED_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>Acme Telemetry — Live Dashboard Docs</title>
  <script type="application/ld+json">
  { "@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Acme Telemetry" }
  </script>
</head>
<body>
  <div id="root">
    <main>
      <h1>Acme Telemetry Platform</h1>
      <h2>Real-Time Ingestion Metrics</h2>
      <p>Acme Telemetry ingests 50,000 events per second with sub-20 ms latency across 12 global edge POPs and a 99.99% uptime SLA for distributed engineering teams.</p>
      <p>Developers can query structured logs, compare release regressions, and export audit trails in JSON or CSV formats with full role-based access control.</p>
      <a href="/docs">Docs</a>
      <a href="/pricing">Pricing</a>
      <a href="/security">Security</a>
      <a href="/status">Status</a>
      <a href="/changelog">Changelog</a>
    </main>
  </div>
</body>
</html>`;

describe("render-gap universal static analyzer & Node live adapter", () => {
  beforeEach(() => {
    clearRenderGapCache();
  });

  it("detects CSR blind spots and SSR-safe HTML purely statically", () => {
    const csr = analyzeStaticRenderGap(CSR_SHELL_HTML, "https://spa.example/");
    expect(csr.mode).toBe("static_heuristic");
    expect(csr.riskLevel).toBe("csr_blind_spot");
    expect(csr.rendered).toBeNull();
    expect(csr.jsDependencyPercent).toBeNull();
    expect(csr.staticSignals.hasEmptyMountShell).toBe(true);
    expect(csr.staticSignals.mountSelectors).toContain("#root");
    expect(csr.staticSignals.hasNoscriptWarning).toBe(true);
    expect(csr.staticSignals.detectedFrameworks).toContain("React / SPA");

    const ssr = analyzeStaticRenderGap(RENDERED_HTML, "https://ssr.example/");
    expect(ssr.riskLevel).toBe("ssr_safe");
    expect(ssr.raw.wordUnits).toBeGreaterThan(40);
    expect(ssr.raw.headingCount).toBe(2);
  });

  it("computes live browser diff showing hidden words, headings, schemas, links, and title mutation", () => {
    const diff = computeRenderGapReport({
      requestedUrl: new URL("https://spa.example/"),
      finalUrl: new URL("https://spa.example/"),
      rawHtml: CSR_SHELL_HTML,
      renderedHtml: RENDERED_HTML,
      renderDurationMs: 1240,
    });

    expect(diff.mode).toBe("live_browser");
    expect(diff.riskLevel).toBe("csr_blind_spot");
    expect(diff.jsDependencyPercent).toBe(100);
    expect(diff.titleChangedByJs).toBe(true);
    expect(diff.hiddenFromAi.hiddenHeadings).toContain("Acme Telemetry Platform");
    expect(diff.hiddenFromAi.hiddenSchemaTypes).toContain("SoftwareApplication");
    expect(diff.hiddenFromAi.hiddenLinkDelta).toBe(5);
    expect(diff.recommendations.some((r) => r.id === "enable-ssr-ssg")).toBe(true);
    expect(diff.recommendations.some((r) => r.id === "ssr-jsonld")).toBe(true);
  });

  it("enforces SSRF protection in @citedock/core/node helpers", async () => {
    await expect(resolvePublicHost("127.0.0.1")).rejects.toThrow(SsrfBlockedError);
    await expect(resolvePublicHost("169.254.169.254")).rejects.toThrow(
      SsrfBlockedError,
    );

    const nodeFetch = createNodeSafeFetch();
    await expect(nodeFetch("http://localhost/secret")).rejects.toThrow(
      SsrfBlockedError,
    );

    const dnsCache = new Map<string, boolean>();
    expect(await isAllowedBrowserRequest("http://127.0.0.1/test", dnsCache)).toBe(
      false,
    );
    expect(await isAllowedBrowserRequest("file:///etc/passwd", dnsCache)).toBe(
      false,
    );
    expect(await isAllowedBrowserRequest("about:blank", dnsCache)).toBe(true);
    expect(
      await isAllowedBrowserRequest("https://public.example/app.js", dnsCache, async () => ({
        address: "93.184.216.34",
        family: 4,
      })),
    ).toBe(true);
  });

  it("runs analyzeRenderGapNode with live Chrome mock and falls back transparently when Chrome is absent", async () => {
    const rawFetcher: FetchLike = async () =>
      new Response(CSR_SHELL_HTML, {
        status: 200,
        headers: { "content-type": "text/html" },
      });

    const live = await analyzeRenderGapNode("https://spa.example/", {
      fetcher: rawFetcher,
      findChromeBinary: () => "/mock/chrome",
      renderWithChrome: async () => ({
        ok: true,
        html: RENDERED_HTML,
        durationMs: 950,
      }),
    });
    expect(live.mode).toBe("live_browser");
    expect(live.riskLevel).toBe("csr_blind_spot");
    expect(live.renderDurationMs).toBe(950);

    const fallback = await analyzeRenderGapNode("https://spa.example/", {
      force: true,
      fetcher: rawFetcher,
      findChromeBinary: () => null,
    });
    expect(fallback.mode).toBe("static_heuristic");
    expect(fallback.rendered).toBeNull();
    expect(fallback.riskLevel).toBe("csr_blind_spot");
    expect(fallback.fallbackReason).toContain("No system Chrome");
  });
});
