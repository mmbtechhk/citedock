import { describe, expect, it } from "vitest";
import {
  auditSite,
  clampMaxPages,
  discoverPageLinks,
  parseSitemapXml,
  selectCrawlUrls,
  type FetchLike,
} from "../src/index.js";

function pageHtml(opts: {
  title: string;
  description: string;
  canonical?: string;
  noindex?: boolean;
  hreflang?: boolean;
  links?: string[];
  h1: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${opts.title}</title>
  <meta name="description" content="${opts.description}" />
  ${opts.canonical ? `<link rel="canonical" href="${opts.canonical}" />` : ""}
  ${opts.noindex ? '<meta name="robots" content="noindex, follow" />' : ""}
  ${
    opts.hreflang
      ? '<link rel="alternate" hreflang="en" href="https://site.example/" /><link rel="alternate" hreflang="x-default" href="https://site.example/" />'
      : ""
  }
</head>
<body>
  <nav>${(opts.links ?? []).map((href) => `<a href="${href}">${href}</a>`).join("")}</nav>
  <main>
    <h1>${opts.h1}</h1>
    <p>${opts.h1} provides developers with 99.9% uptime across 6 regions and transparent USD 19 pricing for teams deploying static documentation sites.</p>
    <p>Configure your deployment workflow in 3 minutes by installing the CLI package, connecting your repository, and running automated validation checks.</p>
  </main>
</body>
</html>`;
}

describe("site-audit bounded multi-page crawler", () => {
  it("clamps maxPages strictly to 1..10 with default 5", () => {
    expect(clampMaxPages(undefined)).toBe(5);
    expect(clampMaxPages(0)).toBe(1);
    expect(clampMaxPages(-3)).toBe(1);
    expect(clampMaxPages(4.8)).toBe(4);
    expect(clampMaxPages(10)).toBe(10);
    expect(clampMaxPages(50)).toBe(10);
  });

  it("parses XML sitemaps and sitemap indexes while filtering off-origin and binary URLs", () => {
    const xml = `<?xml version="1.0"?>
<urlset>
  <url><loc>https://site.example/</loc></url>
  <url><loc>https://site.example/docs</loc></url>
  <url><loc>https://site.example/file.pdf</loc></url>
  <url><loc>https://evil.example/phish</loc></url>
</urlset>`;
    const parsed = parseSitemapXml(xml, "https://site.example");
    expect(parsed.isIndex).toBe(false);
    expect(parsed.urls).toEqual([
      "https://site.example/",
      "https://site.example/docs",
    ]);

    const indexXml = `<sitemapindex><sitemap><loc>https://site.example/sitemap-pages.xml</loc></sitemap></sitemapindex>`;
    const indexParsed = parseSitemapXml(indexXml, "https://site.example");
    expect(indexParsed.isIndex).toBe(true);
    expect(indexParsed.childSitemaps).toEqual([
      "https://site.example/sitemap-pages.xml",
    ]);
  });

  it("discovers nav links before body links and respects robots.txt in selectCrawlUrls", () => {
    const html = `<html><body>
      <nav><a href="/docs">Docs</a><a href="/blocked">Blocked</a></nav>
      <main><a href="/pricing">Pricing</a><a href="/admin/login">Login</a></main>
    </body></html>`;
    const links = discoverPageLinks(html, new URL("https://site.example/"));
    expect(links).toEqual([
      "https://site.example/docs",
      "https://site.example/blocked",
      "https://site.example/pricing",
    ]);

    const { selected } = selectCrawlUrls(
      "https://site.example/",
      links,
      ["https://site.example/blog"],
      "User-agent: *\nDisallow: /blocked\n",
      3,
    );
    expect(selected).not.toContain("https://site.example/blocked");
    expect(selected).toHaveLength(3);
  });

  it("audits multiple pages with bounded concurrency and detects cross-page SEO/GEO conflicts", async () => {
    const pages: Record<string, string> = {
      "https://site.example/": pageHtml({
        title: "Shared Duplicate Title",
        description: "Shared duplicate description across pages on this site.",
        canonical: "https://site.example/",
        hreflang: true,
        links: ["/pricing", "/secret-draft", "/broken"],
        h1: "Site Overview",
      }),
      "https://site.example/pricing": pageHtml({
        title: "Shared Duplicate Title",
        description: "Shared duplicate description across pages on this site.",
        canonical: "https://site.example/", // mismatched canonical!
        hreflang: false,
        h1: "Pricing Plans",
      }),
      "https://site.example/secret-draft": pageHtml({
        title: "Draft Feature Page",
        description: "Unique description for draft page.",
        canonical: "https://site.example/secret-draft",
        noindex: true,
        hreflang: false,
        h1: "Draft Page",
      }),
    };

    const sitemapXml = `<urlset>
      <url><loc>https://site.example/</loc></url>
      <url><loc>https://site.example/pricing</loc></url>
      <url><loc>https://site.example/secret-draft</loc></url>
    </urlset>`;

    const fetcher: FetchLike = async (input) => {
      const url = typeof input === "string" ? input : input.href;
      if (url.endsWith("/robots.txt")) {
        return new Response("User-agent: *\nAllow: /\n", { status: 200 });
      }
      if (url.endsWith("/llms.txt")) {
        return new Response("Not Found", { status: 404 });
      }
      if (url.endsWith("/sitemap.xml")) {
        return new Response(sitemapXml, { status: 200 });
      }
      if (pages[url]) {
        return new Response(pages[url], {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const report = await auditSite("https://site.example/", {
      maxPages: 5,
      concurrency: 2,
      fetcher,
      now: new Date("2026-12-29T00:00:00Z"),
    });

    expect(report.maxPages).toBe(5);
    expect(report.pagesScanned).toBe(3);
    expect(report.failedPages).toHaveLength(1);
    expect(report.failedPages[0].url).toBe("https://site.example/broken");
    expect(report.sitemapFound).toBe(true);
    expect(report.sitemapUrlCount).toBe(3);

    const issueIds = report.issues.map((i) => i.id);
    expect(issueIds).toContain("duplicate-titles");
    expect(issueIds).toContain("duplicate-descriptions");
    expect(issueIds).toContain("inconsistent-canonicals");
    expect(issueIds).toContain("noindex-in-sitemap");
    expect(issueIds).toContain("missing-hreflang");
    expect(issueIds).toContain("missing-llms-txt");
    expect(report.actions.length).toBeGreaterThan(0);
    expect(report.actions[0].priority).toBe("P1");
  });
});
