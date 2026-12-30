import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FetchLike } from "@citedock/core";
import { describe, expect, it } from "vitest";
import {
  CLI_VERSION,
  CliUsageError,
  EXIT_ERROR,
  EXIT_OK,
  EXIT_THRESHOLD_FAILED,
  parseCliArgs,
  runCli,
  shouldUseColor,
} from "../src/index.js";

const RICH_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Acme Cloud — Deterministic Observability Platform</title>
  <meta name="description" content="Acme Cloud provides deterministic search and observability tooling for modern web engineering teams with clear benchmarks and open documentation." />
  <link rel="canonical" href="https://acme.example/" />
  <link rel="alternate" hreflang="en" href="https://acme.example/" />
  <link rel="alternate" hreflang="zh-Hant" href="https://acme.example/zh-hant/" />
  <link rel="alternate" hreflang="x-default" href="https://acme.example/" />
  <meta property="og:title" content="Acme Cloud — Deterministic Observability Platform" />
  <meta property="og:description" content="Deterministic search and observability tooling for engineering teams." />
  <meta property="og:image" content="https://acme.example/og.png" />
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization",
          "@id": "https://acme.example/#organization",
          "name": "Acme Cloud",
          "url": "https://acme.example/",
          "sameAs": ["https://github.com/acme-cloud", "https://en.wikipedia.org/wiki/Acme_Corporation"]
        },
        {
          "@type": "WebSite",
          "@id": "https://acme.example/#website",
          "url": "https://acme.example/",
          "name": "Acme Cloud",
          "publisher": { "@id": "https://acme.example/#organization" }
        },
        {
          "@type": "WebPage",
          "@id": "https://acme.example/#webpage",
          "url": "https://acme.example/",
          "name": "Acme Cloud — Deterministic Observability Platform",
          "isPartOf": { "@id": "https://acme.example/#website" },
          "datePublished": "2026-01-15",
          "dateModified": "2026-12-01"
        }
      ]
    }
  </script>
</head>
<body>
  <header>
    <nav>
      <a href="/docs">Documentation</a>
      <a href="/pricing">Pricing</a>
    </nav>
  </header>
  <main>
    <h1>Acme Cloud Deterministic Observability Platform</h1>
    <p>Acme Cloud is a technical SEO and search observability platform built for SaaS engineering teams, documentation maintainers, and digital commerce publishers. Our engine runs deterministic HTTP, robots.txt, and structured-data audits in under 350 ms per URL at $0 per scan.</p>
    <h2>Core Capabilities and Architecture</h2>
    <p>Every audit inspects 14 AI search, live agent, and model-training crawlers alongside 18 technical SEO criteria, Core Web Vitals HTML signals, and bilingual hreflang coverage. Teams integrate checks into GitHub Actions CI pipelines and local Node.js 22 workflows to prevent crawlability regressions before production deploys.</p>
    <table>
      <thead>
        <tr><th>Plan Tier</th><th>Monthly Price</th><th>Audited URLs</th><th>Median Latency</th></tr>
      </thead>
      <tbody>
        <tr><td>Open Source CLI</td><td>$0 / month (MIT)</td><td>Unlimited local URLs</td><td>240 ms</td></tr>
        <tr><td>Self-Hosted Edge</td><td>$5 / month (Workers)</td><td>100,000 checks / month</td><td>190 ms</td></tr>
        <tr><td>Enterprise Cluster</td><td>$490 / month</td><td>2,500,000 checks / month</td><td>140 ms</td></tr>
      </tbody>
    </table>
    <ul>
      <li>14-bot AI crawler matrix separating 5 AI search bots, 4 live user agents, and 5 training crawlers with robots.txt rule tracing</li>
      <li>Automated /llms.txt structural validation (0-100 rubric), bilingual en/zh-Hant hreflang checks, and JSON-LD @graph verification</li>
      <li>Bounded multi-page site crawl (1 to 10 pages per run) with duplicate title, meta description, and canonical conflict detection</li>
    </ul>
    <h2>Benchmarks and Deployment Requirements</h2>
    <p>Published benchmarks from December 2026 show 99.4% parity between Node.js 22 CLI audits and Cloudflare Workers edge runs across 1,200 public documentation domains. Memory footprint stays below 48 MB per audit with zero external LLM token usage.</p>
    <h2>Frequently Asked Questions</h2>
    <h3>How does Acme Cloud keep audits deterministic?</h3>
    <p>Acme Cloud evaluates live HTTP status codes, robots.txt allow/disallow precedence, semantic HTML structure, and RFC 8259 JSON-LD directly using documented rubrics rather than probabilistic models. Identical inputs always yield identical scores to within 0.0 points.</p>
    <h3>Does Acme Cloud support CI score thresholds?</h3>
    <p>Yes. Teams enforce explicit --min-geo (for example 75/100) and --min-seo (for example 80/100) gates in pull requests so regressions exit with status code 1 and publish Markdown summaries directly in GitHub Actions.</p>
  </main>
</body>
</html>`;

const WEAK_HTML = `<!doctype html>
<html>
<head><title>App</title></head>
<body>
  <div id="root"></div>
  <noscript>Please enable JavaScript to view this app.</noscript>
  <script>window.__APP__ = "${"x".repeat(6000)}";</script>
</body>
</html>`;

const DOCS_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Acme Cloud — Deterministic Observability Platform</title>
  <meta name="description" content="Documentation for Acme Cloud observability workflows and command-line setup guides." />
  <link rel="canonical" href="https://acme.example/docs" />
</head>
<body>
  <main>
    <h1>Acme Cloud Documentation</h1>
    <p>Learn how to configure deterministic audits, interpret crawler matrices, and deploy generated fix kits across your infrastructure safely.</p>
    <h2>Quick Start</h2>
    <p>Install the package via pnpm or npm and execute a check against your staging environment before shipping changes to production.</p>
  </main>
</body>
</html>`;

const ROBOTS_TIERED = `User-agent: OAI-SearchBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: *
Allow: /
Sitemap: https://acme.example/sitemap.xml
`;

const LLMS_TXT = `# Acme Cloud

> Deterministic search and observability tooling for modern web engineering teams.

## Key Pages

- [Home](https://acme.example/): Core platform overview and benchmarks
- [Documentation](https://acme.example/docs): Setup guides and CLI reference
- [Pricing](https://acme.example/pricing): Transparent self-hosted and cloud plans
`;

const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://acme.example/</loc></url>
  <url><loc>https://acme.example/docs</loc></url>
</urlset>`;

function createFixtureFetcher(): FetchLike {
  return async (input) => {
    const url = typeof input === "string" ? input : input.href;
    if (url === "https://acme.example/" || url === "https://acme.example") {
      return new Response(RICH_HTML, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "strict-transport-security": "max-age=31536000",
          "x-content-type-options": "nosniff",
        },
      });
    }
    if (url === "https://acme.example/docs") {
      return new Response(DOCS_HTML, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url === "https://acme.example/pricing") {
      return new Response(DOCS_HTML.replace("Documentation", "Pricing"), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url === "https://acme.example/robots.txt") {
      return new Response(ROBOTS_TIERED, {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    if (url === "https://acme.example/llms.txt") {
      return new Response(LLMS_TXT, {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    if (url === "https://acme.example/llms-full.txt") {
      return new Response(LLMS_TXT, {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    if (url === "https://acme.example/sitemap.xml") {
      return new Response(SITEMAP_XML, {
        status: 200,
        headers: { "content-type": "application/xml" },
      });
    }
    if (url === "https://weak.example/" || url === "https://weak.example") {
      return new Response(WEAK_HTML, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (url === "https://weak.example/robots.txt") {
      return new Response("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    return new Response("Not found", { status: 404 });
  };
}

function captureIo(env: Record<string, string | undefined> = { NO_COLOR: "1" }, isTTY = false) {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      stdout: (chunk: string) => {
        stdout += chunk;
      },
      stderr: (chunk: string) => {
        stderr += chunk;
      },
      env,
      isTTY,
    },
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

describe("parseCliArgs", () => {
  it("parses help and version flags", () => {
    expect(parseCliArgs([])).toEqual({ kind: "help" });
    expect(parseCliArgs(["--help"])).toEqual({ kind: "help" });
    expect(parseCliArgs(["check", "--help"])).toEqual({
      kind: "help",
      topic: "check",
    });
    expect(parseCliArgs(["--version"])).toEqual({ kind: "version" });
    expect(parseCliArgs(["-v"])).toEqual({ kind: "version" });
  });

  it("parses check options with both space and equals forms", () => {
    const cmd = parseCliArgs([
      "check",
      "https://acme.example",
      "--json",
      "--min-geo=75",
      "--min-seo",
      "80",
      "--cwv",
      "--strategy=desktop",
      "--render-gap",
      "--purpose",
      "product",
    ]);
    expect(cmd).toEqual({
      kind: "check",
      url: "https://acme.example",
      format: "json",
      minGeo: 75,
      minSeo: 80,
      cwv: true,
      strategy: "desktop",
      renderGap: true,
      purpose: "product",
      timeoutMs: undefined,
    });
  });

  it("parses compare, site, and fix-kit commands", () => {
    expect(
      parseCliArgs(["compare", "https://acme.example", "https://weak.example", "--markdown"]),
    ).toMatchObject({
      kind: "compare",
      yourUrl: "https://acme.example",
      competitorUrl: "https://weak.example",
      format: "markdown",
    });

    expect(
      parseCliArgs(["site", "https://acme.example", "--max-pages", "7", "--min-geo", "60"]),
    ).toMatchObject({
      kind: "site",
      url: "https://acme.example",
      maxPages: 7,
      minGeo: 60,
      format: "terminal",
    });

    expect(
      parseCliArgs([
        "fix-kit",
        "https://acme.example",
        "--out",
        "./out-dir",
        "--robots-preset",
        "allow_all",
      ]),
    ).toMatchObject({
      kind: "fix-kit",
      url: "https://acme.example",
      outDir: "./out-dir",
      robotsPreset: "allow_all",
      format: "terminal",
    });
  });

  it("rejects invalid flags, mutually exclusive formats, and out-of-range thresholds", () => {
    expect(() => parseCliArgs(["unknown"])).toThrow(CliUsageError);
    expect(() => parseCliArgs(["check"])).toThrow(CliUsageError);
    expect(() => parseCliArgs(["check", "https://acme.example", "--json", "--markdown"])).toThrow(
      CliUsageError,
    );
    expect(() => parseCliArgs(["check", "https://acme.example", "--min-geo", "120"])).toThrow(
      CliUsageError,
    );
    expect(() => parseCliArgs(["check", "https://acme.example", "--strategy", "tablet"])).toThrow(
      CliUsageError,
    );
    expect(() => parseCliArgs(["site", "https://acme.example", "--max-pages", "25"])).toThrow(
      CliUsageError,
    );
    expect(() =>
      parseCliArgs(["fix-kit", "https://acme.example", "--robots-preset", "block_all"]),
    ).toThrow(CliUsageError);
    expect(() => parseCliArgs(["compare", "https://acme.example"])).toThrow(CliUsageError);
  });
});

describe("shouldUseColor", () => {
  it("respects NO_COLOR and TTY state", () => {
    expect(shouldUseColor({ NO_COLOR: "1" }, true)).toBe(false);
    expect(shouldUseColor({ TERM: "dumb" }, true)).toBe(false);
    expect(shouldUseColor({ FORCE_COLOR: "1" }, false)).toBe(true);
    expect(shouldUseColor({}, false)).toBe(false);
    expect(shouldUseColor({}, true)).toBe(true);
  });
});

describe("runCli", () => {
  it("prints help and version cleanly with exit 0", async () => {
    const capHelp = captureIo();
    expect(await runCli(["--help"], { io: capHelp.io })).toBe(EXIT_OK);
    expect(capHelp.getStdout()).toContain("CiteDock CLI");
    expect(capHelp.getStdout()).toContain("fix-kit");

    const capVer = captureIo();
    expect(await runCli(["--version"], { io: capVer.io })).toBe(EXIT_OK);
    expect(capVer.getStdout().trim()).toBe(CLI_VERSION);
  });

  it("runs `check` in terminal (NO_COLOR), JSON, and Markdown modes with CI gates", async () => {
    const fetcher = createFixtureFetcher();

    // Terminal with NO_COLOR -> no ANSI escape sequences
    const capTerm = captureIo({ NO_COLOR: "1" }, true);
    const codeTerm = await runCli(
      ["check", "https://acme.example/", "--min-geo", "50", "--min-seo", "50"],
      { io: capTerm.io, fetcher },
    );
    expect(codeTerm).toBe(EXIT_OK);
    expect(capTerm.getStdout()).not.toContain("\x1b[");
    expect(capTerm.getStdout()).toContain("CITEDOCK");
    expect(capTerm.getStdout()).toContain("CI GATE PASSED");

    // JSON output exposes top-level geo, seo, intelligence (14 bots), fixKit, thresholds
    const capJson = captureIo();
    const codeJson = await runCli(
      ["check", "https://acme.example/", "--json", "--min-geo", "50"],
      { io: capJson.io, fetcher },
    );
    expect(codeJson).toBe(EXIT_OK);
    const parsed = JSON.parse(capJson.getStdout()) as Record<string, unknown>;
    expect(parsed).toHaveProperty("geo");
    expect(parsed).toHaveProperty("seo");
    expect(parsed).toHaveProperty("intelligence");
    expect(parsed).toHaveProperty("fixKit");
    const intel = parsed.intelligence as {
      aiEcosystem: { crawlers: unknown[] };
    };
    expect(intel.aiEcosystem.crawlers).toHaveLength(14);
    expect((parsed.thresholds as { passed: boolean }).passed).toBe(true);

    // Markdown output
    const capMd = captureIo();
    const codeMd = await runCli(["check", "https://acme.example/", "--markdown"], {
      io: capMd.io,
      fetcher,
    });
    expect(codeMd).toBe(EXIT_OK);
    expect(capMd.getStdout()).toContain("## CiteDock Audit");
    expect(capMd.getStdout()).toContain("### GEO 5-Dimension Breakdown");

    // CI gate failure returns exit code 1
    const capFail = captureIo();
    const codeFail = await runCli(
      ["check", "https://weak.example/", "--min-geo", "80", "--min-seo", "80"],
      { io: capFail.io, fetcher },
    );
    expect(codeFail).toBe(EXIT_THRESHOLD_FAILED);
    expect(capFail.getStdout()).toContain("CI GATE FAILED");
  });

  it("supports --cwv and --render-gap enrichments on `check`", async () => {
    const fetcher = createFixtureFetcher();
    const psiFetcher: FetchLike = async () =>
      new Response(
        JSON.stringify({
          lighthouseResult: {
            fetchTime: "2026-12-01T00:00:00.000Z",
            categories: {
              performance: { score: 0.94 },
              accessibility: { score: 0.98 },
              "best-practices": { score: 1 },
              seo: { score: 0.96 },
            },
            audits: {
              "largest-contentful-paint": { numericValue: 1800 },
              "first-contentful-paint": { numericValue: 900 },
              "cumulative-layout-shift": { numericValue: 0.02 },
              "total-blocking-time": { numericValue: 40 },
              "speed-index": { numericValue: 1600 },
              "server-response-time": { numericValue: 210 },
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const cap = captureIo();
    const code = await runCli(
      ["check", "https://acme.example/", "--cwv", "--strategy", "desktop", "--render-gap", "--json"],
      {
        io: cap.io,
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
      },
    );
    expect(code).toBe(EXIT_OK);
    const json = JSON.parse(cap.getStdout()) as {
      cwv: { source: string; strategy: string; scores: { performance: number } };
      renderGap: { mode: string; riskLevel: string };
    };
    expect(json.cwv.source).toBe("google_psi");
    expect(json.cwv.strategy).toBe("desktop");
    expect(json.cwv.scores.performance).toBe(94);
    expect(json.renderGap.mode).toBe("static_heuristic");
    expect(json.renderGap.riskLevel).toBe("ssr_safe");
  });

  it("runs `compare` in terminal, JSON, and Markdown modes", async () => {
    const fetcher = createFixtureFetcher();

    const capTerm = captureIo();
    const codeTerm = await runCli(
      ["compare", "https://acme.example/", "https://weak.example/"],
      { io: capTerm.io, fetcher },
    );
    expect(codeTerm).toBe(EXIT_OK);
    expect(capTerm.getStdout()).toContain("CITEDOCK COMPARE");
    expect(capTerm.getStdout()).toContain("5-DIMENSION GEO DELTAS");
    expect(capTerm.getStdout()).toContain("TOP 3 QUICKEST OVERTAKE ACTIONS");

    const capJson = captureIo();
    const codeJson = await runCli(
      ["compare", "https://acme.example/", "https://weak.example/", "--json"],
      { io: capJson.io, fetcher },
    );
    expect(codeJson).toBe(EXIT_OK);
    const json = JSON.parse(capJson.getStdout()) as {
      winner: { overall: string };
      dimensionDeltas: unknown[];
      quickestOvertake: unknown[];
    };
    expect(json.winner.overall).toBe("you");
    expect(json.dimensionDeltas).toHaveLength(5);
    expect(json.quickestOvertake.length).toBeGreaterThan(0);

    const capMd = captureIo();
    expect(
      await runCli(
        ["compare", "https://acme.example/", "https://weak.example/", "--markdown"],
        { io: capMd.io, fetcher },
      ),
    ).toBe(EXIT_OK);
    expect(capMd.getStdout()).toContain("## CiteDock Comparison");
  });

  it("runs `site` crawl with cross-page conflict detection and CI thresholds", async () => {
    const fetcher = createFixtureFetcher();
    const cap = captureIo();
    const code = await runCli(
      ["site", "https://acme.example/", "--max-pages", "3", "--json", "--min-geo", "99"],
      { io: cap.io, fetcher },
    );
    expect(code).toBe(EXIT_THRESHOLD_FAILED);
    const json = JSON.parse(cap.getStdout()) as {
      pagesScanned: number;
      sitemapFound: boolean;
      issues: { id: string }[];
      thresholds: { passed: boolean };
    };
    expect(json.pagesScanned).toBe(3);
    expect(json.sitemapFound).toBe(true);
    expect(json.issues.some((i) => i.id === "duplicate-titles")).toBe(true);
    expect(json.thresholds.passed).toBe(false);

    const capMd = captureIo();
    expect(
      await runCli(["site", "https://acme.example/", "--max-pages", "2", "--markdown"], {
        io: capMd.io,
        fetcher,
      }),
    ).toBe(EXIT_OK);
    expect(capMd.getStdout()).toContain("## CiteDock Site Audit");
    expect(capMd.getStdout()).toContain("### Page Scorecard");
  });

  it("runs `fix-kit` to stdout and writes valid files with --out <dir>", async () => {
    const fetcher = createFixtureFetcher();

    const capStdout = captureIo();
    expect(
      await runCli(["fix-kit", "https://acme.example/", "--robots-preset", "allow_all"], {
        io: capStdout.io,
        fetcher,
      }),
    ).toBe(EXIT_OK);
    expect(capStdout.getStdout()).toContain("=== llms.txt ===");
    expect(capStdout.getStdout()).toContain("=== robots.txt ===");
    expect(capStdout.getStdout()).toContain("=== schema.jsonld ===");
    expect(capStdout.getStdout()).toContain("=== meta-head.html ===");

    const outDir = await mkdtemp(path.join(tmpdir(), "citedock-cli-test-"));
    try {
      const capOut = captureIo();
      const code = await runCli(
        [
          "fix-kit",
          "https://acme.example/",
          "--out",
          outDir,
          "--robots-preset",
          "search_only",
        ],
        { io: capOut.io, fetcher },
      );
      expect(code).toBe(EXIT_OK);
      expect(capOut.getStdout()).toContain("WROTE");

      const llms = await readFile(path.join(outDir, "llms.txt"), "utf8");
      const robots = await readFile(path.join(outDir, "robots.txt"), "utf8");
      const schemaRaw = await readFile(path.join(outDir, "schema.jsonld"), "utf8");
      const metaHead = await readFile(path.join(outDir, "meta-head.html"), "utf8");

      expect(llms).toContain("# Acme Cloud");
      expect(robots).toContain("OAI-SearchBot");
      expect(robots).toContain("GPTBot");
      const schemaObj = JSON.parse(schemaRaw) as {
        "@context": string;
        "@graph": unknown[];
      };
      expect(schemaObj["@context"]).toBe("https://schema.org");
      expect(Array.isArray(schemaObj["@graph"])).toBe(true);
      expect(metaHead).toContain("<title>");
      expect(metaHead).toContain('rel="canonical"');
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  it("blocks SSRF private/loopback targets and returns exit code 2", async () => {
    const capLoopback = captureIo();
    const code1 = await runCli(["check", "http://127.0.0.1"], {
      io: capLoopback.io,
    });
    expect(code1).toBe(EXIT_ERROR);
    expect(capLoopback.getStderr()).toContain("SSRF");

    const capMeta = captureIo();
    const code2 = await runCli(["check", "http://169.254.169.254/latest/meta-data/"], {
      io: capMeta.io,
    });
    expect(code2).toBe(EXIT_ERROR);
    expect(capMeta.getStderr()).toContain("SSRF");

    const capUsage = captureIo();
    expect(await runCli(["check", "--bogus-flag", "https://acme.example"], { io: capUsage.io })).toBe(
      EXIT_ERROR,
    );
    expect(capUsage.getStderr()).toContain("Unknown option");
  });

  it("returns exit code 2 on network fetch failure and supports colored TTY output + fix-kit JSON", async () => {
    const failingFetcher: FetchLike = async () => {
      throw new Error("ECONNREFUSED");
    };
    const capNet = captureIo();
    expect(
      await runCli(["check", "https://down.example/"], {
        io: capNet.io,
        fetcher: failingFetcher,
      }),
    ).toBe(EXIT_ERROR);
    expect(capNet.getStderr()).toContain("Failed to fetch");

    const fetcher = createFixtureFetcher();
    const capColor = captureIo({}, true);
    expect(await runCli(["check", "https://acme.example/"], { io: capColor.io, fetcher })).toBe(
      EXIT_OK,
    );
    expect(capColor.getStdout()).toContain("\x1b[");

    const capFixJson = captureIo();
    expect(
      await runCli(["fix-kit", "https://acme.example/", "--json"], {
        io: capFixJson.io,
        fetcher,
      }),
    ).toBe(EXIT_OK);
    const fixJson = JSON.parse(capFixJson.getStdout()) as {
      robotsPreset: string;
      fixKit: { artifacts: { llmsTxt: { code: string } } };
    };
    expect(fixJson.robotsPreset).toBe("search_only");
    expect(fixJson.fixKit.artifacts.llmsTxt.code).toContain("# Acme Cloud");
  });
});
