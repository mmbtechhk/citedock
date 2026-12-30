import { PassThrough } from "node:stream";
import type { FetchLike } from "@citedock/core";
import { describe, expect, it } from "vitest";
import {
  createMcpServer,
  JSON_RPC_ERRORS,
  LATEST_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_TOOLS,
  runStdioServer,
  type JsonRpcErrorResponse,
  type JsonRpcSuccessResponse,
} from "../src/index.js";

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Northstar Docs — API Reference</title>
  <meta name="description" content="Complete public technical reference for Northstar API endpoints, authentication rules, and performance benchmarks." />
  <link rel="canonical" href="https://northstar.example/" />
  <meta property="og:title" content="Northstar Docs — API Reference" />
  <meta property="og:description" content="Public technical reference and performance benchmarks." />
  <meta property="og:image" content="https://northstar.example/og.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization",
          "@id": "https://northstar.example/#org",
          "name": "Northstar",
          "url": "https://northstar.example/"
        },
        {
          "@type": "WebSite",
          "@id": "https://northstar.example/#website",
          "url": "https://northstar.example/",
          "name": "Northstar Docs",
          "publisher": { "@id": "https://northstar.example/#org" }
        }
      ]
    }
  </script>
</head>
<body>
  <nav><a href="/guide">Guide</a></nav>
  <main>
    <h1>Northstar API Technical Reference</h1>
    <p>Northstar delivers deterministic developer APIs with server-rendered documentation and machine-readable metadata for search and AI citation engines.</p>
    <h2>Quick Start</h2>
    <p>Authenticate requests using standard bearer tokens and inspect structured JSON responses with predictable latency under 50 milliseconds.</p>
  </main>
</body>
</html>`;

const GUIDE_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>Northstar Guide — Getting Started</title>
  <meta name="description" content="Step-by-step onboarding guide for Northstar API integration and local testing." />
  <link rel="canonical" href="https://northstar.example/guide" />
</head>
<body>
  <main>
    <h1>Getting Started with Northstar</h1>
    <p>Follow this onboarding guide to install the SDK, run your first query, and verify responses in CI pipelines.</p>
  </main>
</body>
</html>`;

const RIVAL_HTML = `<!doctype html>
<html lang="en">
<head><title>Rival</title></head>
<body><div id="root"></div><noscript>Please enable JavaScript.</noscript></body>
</html>`;

function createFixtureFetcher(): FetchLike {
  return async (input) => {
    const url = typeof input === "string" ? input : input.href;
    if (url === "https://northstar.example/" || url === "https://northstar.example") {
      return new Response(SAMPLE_HTML, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url === "https://northstar.example/guide") {
      return new Response(GUIDE_HTML, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url === "https://northstar.example/robots.txt") {
      return new Response("User-agent: *\nAllow: /\nSitemap: https://northstar.example/sitemap.xml\n", {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    if (url === "https://northstar.example/sitemap.xml") {
      return new Response(
        `<urlset><url><loc>https://northstar.example/</loc></url><url><loc>https://northstar.example/guide</loc></url></urlset>`,
        { status: 200, headers: { "content-type": "application/xml" } },
      );
    }
    if (url === "https://rival.example/" || url === "https://rival.example") {
      return new Response(RIVAL_HTML, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url === "https://rival.example/robots.txt") {
      return new Response("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    return new Response("Not Found", { status: 404 });
  };
}

function createPsiFixtureFetcher(): FetchLike {
  return async () =>
    new Response(
      JSON.stringify({
        lighthouseResult: {
          fetchTime: "2026-12-01T00:00:00.000Z",
          categories: {
            performance: { score: 0.91 },
            accessibility: { score: 0.95 },
            "best-practices": { score: 0.96 },
            seo: { score: 0.98 },
          },
          audits: {
            "largest-contentful-paint": { numericValue: 2100 },
            "first-contentful-paint": { numericValue: 1100 },
            "cumulative-layout-shift": { numericValue: 0.03 },
            "total-blocking-time": { numericValue: 65 },
            "speed-index": { numericValue: 1900 },
            "server-response-time": { numericValue: 180 },
          },
        },
        loadingExperience: {
          overall_category: "FAST",
          metrics: {
            LARGEST_CONTENTFUL_PAINT_MS: { percentile: 1900, category: "FAST" },
            INTERACTION_TO_NEXT_PAINT: { percentile: 110, category: "FAST" },
            CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 2, category: "FAST" },
          },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
}

describe("@citedock/mcp protocol lifecycle & schema validity", () => {
  it("negotiates protocol versions 2024-11-05 and 2025-03-26 on initialize", async () => {
    const server = createMcpServer();

    const res2024 = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05" },
    })) as JsonRpcSuccessResponse;
    expect(res2024.result).toMatchObject({
      protocolVersion: "2024-11-05",
      serverInfo: { name: MCP_SERVER_NAME },
      capabilities: { tools: { listChanged: false } },
    });

    const resUnknown = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: { protocolVersion: "2020-01-01" },
    })) as JsonRpcSuccessResponse;
    expect(
      (resUnknown.result as { protocolVersion: string }).protocolVersion,
    ).toBe(LATEST_PROTOCOL_VERSION);

    // notifications/initialized produces no response
    expect(
      await server.handleMessage({
        jsonrpc: "2.0",
        method: "notifications/initialized",
      }),
    ).toBeNull();

    // ping returns empty object
    const pingRes = (await server.handleMessage({
      jsonrpc: "2.0",
      id: "ping-1",
      method: "ping",
    })) as JsonRpcSuccessResponse;
    expect(pingRes.result).toEqual({});
  });

  it("lists all 6 tools with valid JSON schemas", async () => {
    const server = createMcpServer();
    const res = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/list",
    })) as JsonRpcSuccessResponse;

    const { tools } = res.result as { tools: typeof MCP_TOOLS };
    expect(tools).toHaveLength(6);
    expect(tools.map((t) => t.name)).toEqual([
      "audit_url",
      "compare_urls",
      "audit_site",
      "generate_fix_kit",
      "check_render_gap",
      "check_cwv",
    ]);

    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(20);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(Array.isArray(tool.inputSchema.required)).toBe(true);
      expect(tool.inputSchema.required.length).toBeGreaterThan(0);
      for (const reqKey of tool.inputSchema.required) {
        expect(tool.inputSchema.properties).toHaveProperty(reqKey);
      }
      expect(tool.annotations.readOnlyHint).toBe(true);
    }
  });

  it("handles parse errors, unknown methods, and unknown tools cleanly", async () => {
    const server = createMcpServer();

    const parseLine = await server.handleLine("{not-valid-json");
    expect(parseLine).not.toBeNull();
    const parseErr = JSON.parse(parseLine!) as JsonRpcErrorResponse;
    expect(parseErr.error.code).toBe(JSON_RPC_ERRORS.PARSE_ERROR);

    const unknownMethod = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 10,
      method: "nonexistent/method",
    })) as JsonRpcErrorResponse;
    expect(unknownMethod.error.code).toBe(JSON_RPC_ERRORS.METHOD_NOT_FOUND);

    const unknownTool = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "does_not_exist", arguments: {} },
    })) as JsonRpcErrorResponse;
    expect(unknownTool.error.code).toBe(JSON_RPC_ERRORS.INVALID_PARAMS);
  });
});

describe("@citedock/mcp tools/call execution and SSRF protection", () => {
  const fetcher = createFixtureFetcher();
  const psiFetcher = createPsiFixtureFetcher();
  const server = createMcpServer({
    fetcher,
    psiFetcher,
    resolveHost: async () => ({ address: "93.184.216.34", family: 4 }),
    renderGapFn: async (url, opts) => {
      const { analyzeRenderGapNode } = await import("@citedock/core/node");
      return analyzeRenderGapNode(url, {
        ...opts,
        findChromeBinary: () => null,
        force: true,
      });
    },
  });

  it("executes all 6 tools and returns summary text + valid JSON payloads", async () => {
    // 1. audit_url
    const auditRes = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 101,
      method: "tools/call",
      params: { name: "audit_url", arguments: { url: "https://northstar.example/" } },
    })) as JsonRpcSuccessResponse;
    const auditResult = auditRes.result as {
      isError: boolean;
      content: { type: string; text: string }[];
    };
    expect(auditResult.isError).toBe(false);
    expect(auditResult.content).toHaveLength(2);
    expect(auditResult.content[0].text).toContain("CiteDock Audit:");
    const auditData = JSON.parse(auditResult.content[1].text) as {
      geo: { score: number };
      seo: { score: number };
      intelligence: { aiEcosystem: { crawlers: unknown[] } };
      fixKit: unknown;
    };
    expect(auditData.geo.score).toBeGreaterThan(0);
    expect(auditData.intelligence.aiEcosystem.crawlers).toHaveLength(14);
    expect(auditData.fixKit).toBeDefined();

    // 2. compare_urls
    const compareRes = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 102,
      method: "tools/call",
      params: {
        name: "compare_urls",
        arguments: {
          yourUrl: "https://northstar.example/",
          competitorUrl: "https://rival.example/",
        },
      },
    })) as JsonRpcSuccessResponse;
    const compareResult = compareRes.result as {
      isError: boolean;
      content: { type: string; text: string }[];
    };
    expect(compareResult.isError).toBe(false);
    const compareData = JSON.parse(compareResult.content[1].text) as {
      winner: { overall: string };
      dimensionDeltas: unknown[];
      quickestOvertake: unknown[];
    };
    expect(compareData.winner.overall).toBe("you");
    expect(compareData.dimensionDeltas).toHaveLength(5);
    expect(compareData.quickestOvertake.length).toBeGreaterThan(0);

    // 3. audit_site
    const siteRes = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 103,
      method: "tools/call",
      params: {
        name: "audit_site",
        arguments: { url: "https://northstar.example/", maxPages: 3 },
      },
    })) as JsonRpcSuccessResponse;
    const siteResult = siteRes.result as {
      isError: boolean;
      content: { type: string; text: string }[];
    };
    expect(siteResult.isError).toBe(false);
    const siteData = JSON.parse(siteResult.content[1].text) as {
      pagesScanned: number;
      sitemapFound: boolean;
    };
    expect(siteData.pagesScanned).toBe(2);
    expect(siteData.sitemapFound).toBe(true);

    // 4. generate_fix_kit
    const fixRes = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 104,
      method: "tools/call",
      params: {
        name: "generate_fix_kit",
        arguments: { url: "https://northstar.example/", robotsPreset: "search_only" },
      },
    })) as JsonRpcSuccessResponse;
    const fixResult = fixRes.result as {
      isError: boolean;
      content: { type: string; text: string }[];
    };
    expect(fixResult.isError).toBe(false);
    const fixData = JSON.parse(fixResult.content[1].text) as {
      files: Record<string, string>;
    };
    expect(fixData.files["llms.txt"]).toContain("# Northstar");
    expect(fixData.files["robots.txt"]).toContain("OAI-SearchBot");
    expect(JSON.parse(fixData.files["schema.jsonld"])["@context"]).toBe(
      "https://schema.org",
    );
    expect(fixData.files["meta-head.html"]).toContain("<title>");

    // 5. check_render_gap
    const rgRes = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 105,
      method: "tools/call",
      params: {
        name: "check_render_gap",
        arguments: { url: "https://northstar.example/", force: true },
      },
    })) as JsonRpcSuccessResponse;
    const rgResult = rgRes.result as {
      isError: boolean;
      content: { type: string; text: string }[];
    };
    expect(rgResult.isError).toBe(false);
    const rgData = JSON.parse(rgResult.content[1].text) as {
      mode: string;
      riskLevel: string;
    };
    expect(rgData.mode).toBe("static_heuristic");
    expect(rgData.riskLevel).toBe("ssr_safe");

    // 6. check_cwv
    const cwvRes = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 106,
      method: "tools/call",
      params: {
        name: "check_cwv",
        arguments: { url: "https://northstar.example/", strategy: "mobile", force: true },
      },
    })) as JsonRpcSuccessResponse;
    const cwvResult = cwvRes.result as {
      isError: boolean;
      content: { type: string; text: string }[];
    };
    expect(cwvResult.isError).toBe(false);
    const cwvData = JSON.parse(cwvResult.content[1].text) as {
      source: string;
      scores: { performance: number };
      fieldCrux: { overallCategory: string };
    };
    expect(cwvData.source).toBe("google_psi");
    expect(cwvData.scores.performance).toBe(91);
    expect(cwvData.fieldCrux.overallCategory).toBe("FAST");
  });

  it("blocks SSRF private/loopback/metadata targets and invalid tool inputs with isError: true", async () => {
    const ssrfLoopback = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 201,
      method: "tools/call",
      params: { name: "audit_url", arguments: { url: "http://127.0.0.1:8080" } },
    })) as JsonRpcSuccessResponse;
    const loopbackResult = ssrfLoopback.result as {
      isError: boolean;
      content: { text: string }[];
    };
    expect(loopbackResult.isError).toBe(true);
    expect(loopbackResult.content[0].text).toContain("SSRF_BLOCKED");

    const ssrfMetadata = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 202,
      method: "tools/call",
      params: {
        name: "check_cwv",
        arguments: { url: "http://169.254.169.254/latest/meta-data/" },
      },
    })) as JsonRpcSuccessResponse;
    const metaResult = ssrfMetadata.result as {
      isError: boolean;
      content: { text: string }[];
    };
    expect(metaResult.isError).toBe(true);
    expect(metaResult.content[0].text).toContain("SSRF_BLOCKED");

    const invalidArgs = (await server.handleMessage({
      jsonrpc: "2.0",
      id: 203,
      method: "tools/call",
      params: {
        name: "audit_site",
        arguments: { url: "https://northstar.example/", maxPages: 99 },
      },
    })) as JsonRpcSuccessResponse;
    const invalidResult = invalidArgs.result as {
      isError: boolean;
      content: { text: string }[];
    };
    expect(invalidResult.isError).toBe(true);
    expect(invalidResult.content[0].text).toContain("INVALID_ARGUMENTS");
  });

  it("streams newline-delimited JSON-RPC over stdio end-to-end", async () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    let outText = "";
    stdout.on("data", (chunk: Buffer) => {
      outText += chunk.toString("utf8");
    });

    const running = runStdioServer({
      stdin,
      stdout,
      stderr,
      deps: { fetcher },
    });

    stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } })}\n`,
    );
    stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
    );
    stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`,
    );
    stdin.end();

    await running;

    const lines = outText
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as JsonRpcSuccessResponse);
    expect(lines).toHaveLength(2);
    expect(lines[0].id).toBe(1);
    expect(lines[1].id).toBe(2);
    expect((lines[1].result as { tools: unknown[] }).tools).toHaveLength(6);
  });

  it("supports audit_url with includeFixKit: false and JSON-RPC batch requests", async () => {
    const res = (await server.handleMessage([
      {
        jsonrpc: "2.0",
        id: "b1",
        method: "ping",
      },
      {
        jsonrpc: "2.0",
        method: "notifications/initialized",
      },
      {
        jsonrpc: "2.0",
        id: "b2",
        method: "tools/call",
        params: {
          name: "audit_url",
          arguments: { url: "https://northstar.example/", includeFixKit: false },
        },
      },
    ])) as JsonRpcSuccessResponse[];

    expect(Array.isArray(res)).toBe(true);
    expect(res).toHaveLength(2);
    expect(res[0].id).toBe("b1");
    expect(res[1].id).toBe("b2");
    const toolRes = res[1].result as {
      isError: boolean;
      content: { text: string }[];
    };
    expect(toolRes.isError).toBe(false);
    const parsed = JSON.parse(toolRes.content[1].text) as Record<string, unknown>;
    expect(parsed.fixKit).toBeUndefined();
    expect(parsed.geo).toBeDefined();
  });
});
