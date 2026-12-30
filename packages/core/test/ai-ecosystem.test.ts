import { describe, expect, it } from "vitest";
import {
  AI_ECOSYSTEM_BOTS,
  analyzeAiEcosystem,
  analyzeRobotsMatrix,
  evaluateAiBotRobots,
  lintLlmsTxt,
  parseContentSignals,
} from "../src/index.js";

describe("ai-ecosystem: 14-bot matrix, Content-Signal, and llms.txt linter", () => {
  it("defines exactly 14 bots across 3 tiers (5 search, 4 agents, 5 training)", () => {
    expect(AI_ECOSYSTEM_BOTS).toHaveLength(14);
    expect(AI_ECOSYSTEM_BOTS.filter((b) => b.category === "search")).toHaveLength(5);
    expect(AI_ECOSYSTEM_BOTS.filter((b) => b.category === "agent")).toHaveLength(4);
    expect(AI_ECOSYSTEM_BOTS.filter((b) => b.category === "training")).toHaveLength(5);
  });

  it("evaluates tiered search_only robots.txt with RFC 9309 exact-token precedence", () => {
    const robots = `
User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
User-agent: PerplexityBot
User-agent: Googlebot
User-agent: Bingbot
Allow: /

User-agent: ChatGPT-User
User-agent: Claude-User
User-agent: Perplexity-User
User-agent: MistralAI-User
Allow: /

User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: Meta-ExternalAgent
Disallow: /

User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Disallow: /admin/
Allow: /
Sitemap: https://example.com/sitemap.xml
`;

    const report = analyzeAiEcosystem({
      robotsText: robots,
      robotsStatus: 200,
      path: "/docs/guide",
      html: '<html lang="en"><head><link rel="alternate" type="text/markdown" href="/docs/guide.md"></head></html>',
      llmsTxtBody: null,
    });

    expect(report.summary.searchAllowed).toBe(5);
    expect(report.summary.agentAllowed).toBe(4);
    expect(report.summary.trainingAllowed).toBe(0);
    expect(report.summary.trainingBlocked).toBe(5);
    expect(report.summary.policyProfile).toBe("search_only");
    expect(report.sitemapsInRobots).toEqual(["https://example.com/sitemap.xml"]);
    expect(report.contentSignals.hasContentSignal).toBe(true);
    expect(report.contentSignals.search).toBe("yes");
    expect(report.contentSignals.aiInput).toBe("yes");
    expect(report.contentSignals.aiTrain).toBe("no");
    expect(report.llmsTxt.markdownDiscovery.hasMarkdownAlternateLink).toBe(true);
  });

  it("handles wildcard blocks, partial path restrictions, and blocked_all profiles", () => {
    const partialRobots = `
User-agent: *
Disallow: /private/
Allow: /
`;
    const home = evaluateAiBotRobots(partialRobots, "OAI-SearchBot", "/");
    expect(home.status).toBe("partial");
    expect(home.currentPathAllowed).toBe(true);
    expect(home.restrictedPaths).toContain("/private/");

    const priv = evaluateAiBotRobots(partialRobots, "OAI-SearchBot", "/private/report");
    expect(priv.status).toBe("blocked");
    expect(priv.currentPathAllowed).toBe(false);

    const blockedAll = analyzeAiEcosystem({
      robotsText: "User-agent: *\nDisallow: /\n",
      path: "/",
      html: "",
      llmsTxtBody: null,
    });
    expect(blockedAll.summary.searchAllowed).toBe(0);
    expect(blockedAll.summary.policyProfile).toBe("blocked_all");

    const openMatrix = analyzeRobotsMatrix(null, "/");
    expect(openMatrix.every((c) => c.status === "implicit_allowed")).toBe(true);
  });

  it("parses HTML meta robots and X-Robots-Tag directives", () => {
    const signals = parseContentSignals(
      "User-agent: *\nContent-Signal: ai-train=no, search=yes\n",
      `<head>
        <meta name="robots" content="index, noai, max-snippet:120" />
        <meta name="googlebot" content="nosnippet" />
      </head>`,
      "noimageai, max-snippet:0",
    );

    expect(signals.aiTrain).toBe("no");
    expect(signals.search).toBe("yes");
    expect(signals.metaDirectives.noai).toBe(true);
    expect(signals.metaDirectives.noimageai).toBe(true);
    expect(signals.metaDirectives.nosnippet).toBe(true);
    expect(signals.metaDirectives.noindex).toBe(false);
    expect(signals.metaDirectives.maxSnippet).toBe(0);
  });

  it("lints valid, partial, missing, and HTML-fallback /llms.txt manifests", () => {
    const validLlms = `# CiteDock

> CiteDock is an open-source SEO and GEO auditing toolkit for AI search visibility.

## Documentation

- [Getting Started](https://citedock.dev/docs/start): Install the CLI and run your first audit.
- [Core Engine](https://citedock.dev/docs/core): Deterministic 14-bot AI matrix and scoring rules.

## Reference

- [CLI Commands](https://citedock.dev/docs/cli): Full command flags and JSON output examples.
`;
    const valid = lintLlmsTxt(validLlms, {
      httpStatus: 200,
      llmsFullTxtPresent: true,
      html: '<link rel="alternate" type="text/plain" href="/llms.txt">',
    });
    expect(valid.present).toBe(true);
    expect(valid.status).toBe("valid");
    expect(valid.grade).toBe("A");
    expect(valid.score).toBe(100);
    expect(valid.h1Title).toBe("CiteDock");
    expect(valid.h2SectionCount).toBe(2);
    expect(valid.markdownLinkCount).toBe(3);
    expect(valid.describedLinkCount).toBe(3);
    expect(valid.llmsFullTxtPresent).toBe(true);
    expect(valid.markdownDiscovery.hasLlmsTxtLinkInHtml).toBe(true);

    const htmlFallback = lintLlmsTxt("<!DOCTYPE html><html><body>SPA Shell</body></html>");
    expect(htmlFallback.present).toBe(false);
    expect(htmlFallback.status).toBe("invalid_html");
    expect(htmlFallback.grade).toBe("D");

    const missing = lintLlmsTxt(null);
    expect(missing.present).toBe(false);
    expect(missing.status).toBe("missing");
    expect(missing.grade).toBe("missing");

    const partial = lintLlmsTxt("# Only Heading\nSome plain text without links.");
    expect(partial.status).toBe("partial");
    expect(partial.issues.length).toBeGreaterThanOrEqual(3);
  });
});
