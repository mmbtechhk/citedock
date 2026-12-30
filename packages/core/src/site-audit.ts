import { parse, type HTMLElement } from "node-html-parser";
import { auditFromFetch, type AuditReport } from "./audit.js";
import {
  extractSecurityHeaders,
  fetchSiteBundle,
  MAX_BODY_BYTES,
  readBoundedText,
  safeFetch,
  type FetchSiteOptions,
} from "./fetch.js";
import { isExplicitlyHidden } from "./html.js";
import { crawlerBlocked } from "./robots.js";
import { collapseWhitespace } from "./text.js";
import {
  gradeForScore,
  roundOne,
  type AuditGrade,
  type AuditPriority,
  type RequestedPurpose,
  type SiteFetch,
} from "./types.js";
import { assertPublicUrl, isBlockedHost, normalizeUrl } from "./url.js";

export const SITE_AUDIT_MIN_PAGES = 1;
export const SITE_AUDIT_MAX_PAGES = 10;
export const SITE_AUDIT_DEFAULT_PAGES = 5;
export const SITE_AUDIT_DEFAULT_CONCURRENCY = 2;
const MAX_SITEMAP_BYTES = 256 * 1024;

const SKIP_PATH_RE =
  /^\/api(?:\/|$)|(?:^|\/)(?:wp-admin|wp-login|admin|login|logout|sign[-_]?out|sign[-_]?in|auth|account|cart|checkout|delete|remove|unsubscribe|reset|activate|confirm|download|feed)(?:[./_-]|$)/i;

const BINARY_EXT_RE =
  /\.(?:pdf|zip|gz|tar|xml|json|txt|csv|png|jpe?g|webp|svg|gif|ico|mp4|mp3|wav|woff2?|ttf|eot|css|js|map)$/i;

export interface AuditSiteOptions extends FetchSiteOptions {
  /** Number of pages to audit, clamped to 1..10 (default: 5). */
  maxPages?: number;
  /** Concurrent secondary page fetches, clamped to 1..4 (default: 2). */
  concurrency?: number;
  /** Page purpose override passed to each audited page (default: "auto"). */
  purpose?: RequestedPurpose;
  /** Override current timestamp for deterministic testing. */
  now?: Date;
}

export interface SiteAuditPageCard {
  url: string;
  title: string | null;
  metaDescription: string | null;
  overallScore: number;
  overallGrade: AuditGrade;
  geoScore: number;
  geoGrade: AuditGrade;
  seoScore: number;
  seoGrade: AuditGrade;
  readinessScore: number;
  topIssue: string | null;
  noindex: boolean;
  canonicalMatches: boolean;
  canonicalUrl: string | null;
  inSitemap: boolean;
  hreflangCount: number;
  wordUnits: number;
}

export type SiteAuditIssueId =
  | "duplicate-titles"
  | "duplicate-descriptions"
  | "inconsistent-canonicals"
  | "noindex-in-sitemap"
  | "missing-hreflang"
  | "blocked-ai-crawlers"
  | "missing-llms-txt";

export interface SiteAuditCrossPageIssue {
  id: SiteAuditIssueId;
  severity: "blocker" | "major" | "minor";
  title: string;
  detail: string;
  affectedUrls: string[];
}

export interface SiteAuditAction {
  priority: AuditPriority;
  id: string;
  title: string;
  why: string;
  affectedCount: number;
}

export interface SiteAuditReport {
  seedUrl: string;
  host: string;
  auditedAt: string;
  analysis: "deterministic";
  tokenUsage: 0;
  maxPages: number;
  pagesDiscovered: number;
  pagesScanned: number;
  sitemapFound: boolean;
  sitemapUrlCount: number;
  avgGeo: number;
  avgSeo: number;
  avgReadiness: number;
  overallScore: number;
  overallGrade: AuditGrade;
  pages: SiteAuditPageCard[];
  failedPages: { url: string; error: string }[];
  issues: SiteAuditCrossPageIssue[];
  actions: SiteAuditAction[];
}

export interface CrawledPageDetail {
  card: SiteAuditPageCard;
  report: AuditReport;
  hreflangLangs: string[];
}

export function clampMaxPages(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return SITE_AUDIT_DEFAULT_PAGES;
  }
  return Math.max(
    SITE_AUDIT_MIN_PAGES,
    Math.min(SITE_AUDIT_MAX_PAGES, Math.floor(raw)),
  );
}

export function canonicalUrlKey(raw: string): string {
  const parsed = normalizeUrl(raw);
  if (!parsed) return raw.trim().toLowerCase();
  const pathname =
    parsed.pathname.length > 1 && parsed.pathname.endsWith("/")
      ? parsed.pathname.slice(0, -1)
      : parsed.pathname;
  return `${parsed.origin.toLowerCase()}${pathname}`;
}

function isCrawlableSameOriginUrl(raw: string, origin: string): URL | null {
  const parsed = normalizeUrl(raw);
  if (!parsed) return null;
  if (parsed.origin !== origin) return null;
  if (parsed.search) return null;
  if (isBlockedHost(parsed.hostname)) return null;
  let decodedPath = parsed.pathname;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    // Keep raw pathname
  }
  if (SKIP_PATH_RE.test(decodedPath) || BINARY_EXT_RE.test(decodedPath)) {
    return null;
  }
  return parsed;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/** Safely extracts same-origin URLs from XML sitemap text without XML entity expansion. */
export function parseSitemapXml(
  xml: string,
  origin: string,
): { urls: string[]; childSitemaps: string[]; isIndex: boolean } {
  const isIndex = /<sitemapindex\b/i.test(xml);
  const locRe = /<loc>\s*([^<]{1,2048}?)\s*<\/loc>/gi;
  const rawLocs: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = locRe.exec(xml)) !== null && rawLocs.length < 500) {
    const cleaned = decodeXmlEntities(match[1].trim());
    if (cleaned) rawLocs.push(cleaned);
  }

  if (isIndex) {
    const childSitemaps: string[] = [];
    const seen = new Set<string>();
    for (const loc of rawLocs) {
      const parsed = normalizeUrl(loc);
      if (parsed && parsed.origin === origin && !isBlockedHost(parsed.hostname)) {
        if (!seen.has(parsed.href)) {
          seen.add(parsed.href);
          childSitemaps.push(parsed.href);
        }
      }
    }
    return { urls: [], childSitemaps: childSitemaps.slice(0, 3), isIndex: true };
  }

  const urls: string[] = [];
  const seen = new Set<string>();
  for (const loc of rawLocs) {
    const parsed = isCrawlableSameOriginUrl(loc, origin);
    if (!parsed) continue;
    const key = canonicalUrlKey(parsed.href);
    if (!seen.has(key)) {
      seen.add(key);
      urls.push(parsed.href);
    }
  }
  return { urls, childSitemaps: [], isIndex: false };
}

/** Extracts prioritized same-origin links from HTML (`<nav>`/`<header>` first, then `<main>`, then `<a>`). */
export function discoverPageLinks(html: string, baseUrl: URL): string[] {
  const root = parse(html);
  for (const node of root.querySelectorAll(
    "script, style, noscript, template, [hidden]",
  )) {
    node.remove();
  }
  for (const node of root.querySelectorAll("[aria-hidden], [style]")) {
    if (isExplicitlyHidden(node)) node.remove();
  }

  const scored = new Map<string, { url: string; priority: number }>();
  const collect = (node: HTMLElement, priority: number) => {
    if (
      node.hasAttribute("download") ||
      /\b(?:nofollow|sponsored|ugc)\b/i.test(node.getAttribute("rel") ?? "")
    ) {
      return;
    }
    const rawHref = node.getAttribute("href")?.trim();
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      /^(?:mailto:|tel:|javascript:|data:)/i.test(rawHref)
    ) {
      return;
    }
    let resolved: URL;
    try {
      resolved = new URL(rawHref, baseUrl);
    } catch {
      return;
    }
    const clean = isCrawlableSameOriginUrl(resolved.href, baseUrl.origin);
    if (!clean) return;
    const key = canonicalUrlKey(clean.href);
    const prev = scored.get(key);
    if (!prev || priority > prev.priority) {
      scored.set(key, { url: clean.href, priority });
    }
  };

  for (const node of root.querySelectorAll("nav a[href], header a[href]")) {
    collect(node, 3);
  }
  for (const node of root.querySelectorAll("main a[href], article a[href]")) {
    collect(node, 2);
  }
  for (const node of root.querySelectorAll("a[href]")) collect(node, 1);

  return [...scored.values()]
    .sort((a, b) => b.priority - a.priority || a.url.length - b.url.length)
    .map((item) => item.url);
}

export function selectCrawlUrls(
  seedFinalUrl: string,
  homepageLinks: string[],
  sitemapUrls: string[],
  robotsText: string | null,
  maxPages: number,
): { selected: string[]; discoveredCount: number } {
  const seedKey = canonicalUrlKey(seedFinalUrl);
  const discovered = new Map<string, string>();
  discovered.set(seedKey, seedFinalUrl);

  const allowRobots = (href: string): boolean => {
    try {
      const u = new URL(href);
      return !crawlerBlocked(robotsText, "CiteDock", u.pathname);
    } catch {
      return false;
    }
  };

  const interleaved: string[] = [];
  const maxLen = Math.max(homepageLinks.length, sitemapUrls.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (i < homepageLinks.length) interleaved.push(homepageLinks[i]);
    if (i < sitemapUrls.length) interleaved.push(sitemapUrls[i]);
  }

  const ordered: string[] = [seedFinalUrl];
  for (const candidate of interleaved) {
    const key = canonicalUrlKey(candidate);
    if (discovered.has(key)) continue;
    if (!allowRobots(candidate)) continue;
    discovered.set(key, candidate);
    ordered.push(candidate);
  }

  return {
    selected: ordered.slice(0, clampMaxPages(maxPages)),
    discoveredCount: discovered.size,
  };
}

function detectNoindex(html: string, xRobotsTag?: string | null): boolean {
  const root = parse(html);
  const metaDirectives = root
    .querySelectorAll("meta")
    .filter((node) =>
      ["robots", "googlebot"].includes(
        (node.getAttribute("name") ?? "").toLowerCase(),
      ),
    )
    .map((node) => node.getAttribute("content") ?? "");
  const headerParts = (xRobotsTag ?? "")
    .split(/,(?=\s*[\w-]+\s*:)/)
    .filter(
      (part) => !/^\s*[\w-]+\s*:/.test(part) || /^\s*googlebot\s*:/i.test(part),
    );
  return [...metaDirectives, ...headerParts].some((val) =>
    /\b(?:noindex|none)\b/i.test(val),
  );
}

function extractHreflangs(html: string): string[] {
  const root = parse(html);
  const langs: string[] = [];
  const seen = new Set<string>();
  for (const link of root.querySelectorAll('link[rel="alternate"][hreflang]')) {
    const code = collapseWhitespace(link.getAttribute("hreflang") ?? "");
    if (code && !seen.has(code.toLowerCase())) {
      seen.add(code.toLowerCase());
      langs.push(code);
    }
  }
  return langs;
}

function topIssueFromReport(report: AuditReport): string | null {
  if (report.geo.findings[0]) return report.geo.findings[0].title;
  const failedSeo = report.seo.checks.find(
    (c) => c.status === "fail" || c.status === "warning",
  );
  return failedSeo ? failedSeo.title : null;
}

function buildPageDetail(
  pageUrl: URL,
  site: SiteFetch,
  sitemapKeys: Set<string>,
  options: { purpose?: RequestedPurpose; now?: Date },
): CrawledPageDetail {
  const report = auditFromFetch(pageUrl, site, options);
  const rawHtml = site.html ?? "";
  const noindex = detectNoindex(rawHtml, site.xRobotsTag);
  const hreflangLangs = extractHreflangs(rawHtml);

  let resolvedCanonical: string | null = null;
  const rawCanonical = report.intelligence.seo2027.serpSocial.serp.canonical;
  if (rawCanonical) {
    try {
      const c = new URL(rawCanonical, site.finalUrl);
      resolvedCanonical = normalizeUrl(c.href)?.href ?? null;
    } catch {
      resolvedCanonical = null;
    }
  }
  const canonicalMatches =
    resolvedCanonical !== null &&
    canonicalUrlKey(resolvedCanonical) === canonicalUrlKey(site.finalUrl);

  const inSitemap =
    sitemapKeys.has(canonicalUrlKey(site.finalUrl)) ||
    sitemapKeys.has(canonicalUrlKey(pageUrl.href));

  return {
    card: {
      url: site.finalUrl,
      title: report.intelligence.seo2027.serpSocial.serp.title,
      metaDescription: report.intelligence.seo2027.serpSocial.serp.description,
      overallScore: report.overallScore,
      overallGrade: report.overallGrade,
      geoScore: report.geo.score,
      geoGrade: report.geo.grade,
      seoScore: report.seo.score,
      seoGrade: report.seo.grade,
      readinessScore: report.intelligence.readinessSummary.score,
      topIssue: topIssueFromReport(report),
      noindex,
      canonicalMatches,
      canonicalUrl: resolvedCanonical,
      inSitemap,
      hreflangCount: hreflangLangs.length,
      wordUnits: report.seo.content.textUnits,
    },
    report,
    hreflangLangs,
  };
}

async function fetchSitemapUrls(
  originUrl: URL,
  seedSite: SiteFetch,
  options: AuditSiteOptions,
): Promise<{ found: boolean; urls: string[] }> {
  const candidates: string[] = [];
  if (seedSite.robotsText) {
    for (const raw of seedSite.robotsText.split(/\r?\n/)) {
      const m = raw.replace(/#.*$/, "").trim().match(/^sitemap\s*:\s*(\S+)/i);
      if (m) {
        const parsed = normalizeUrl(m[1]);
        if (
          parsed &&
          parsed.origin === originUrl.origin &&
          !isBlockedHost(parsed.hostname)
        ) {
          candidates.push(parsed.href);
        }
      }
    }
  }

  const defaultSitemap = new URL("/sitemap.xml", originUrl).href;

  // Reuse already-fetched root /sitemap.xml if no custom sitemap takes precedence
  if (
    seedSite.sitemapPresent &&
    seedSite.sitemapXml &&
    (candidates.length === 0 || candidates[0] === defaultSitemap)
  ) {
    const parsed = parseSitemapXml(seedSite.sitemapXml, originUrl.origin);
    if (parsed.urls.length > 0) {
      return { found: true, urls: parsed.urls };
    }
    if (parsed.isIndex && parsed.childSitemaps.length > 0) {
      try {
        const child = await safeFetch(parsed.childSitemaps[0], {
          fetcher: options.fetcher,
          timeoutMs: options.timeoutMs,
          maxRedirects: options.maxRedirects,
          userAgent: options.userAgent,
          accept: "application/xml,text/xml,text/plain;q=0.8,*/*;q=0.5",
        });
        if (child.response.ok) {
          const childXml = await readBoundedText(
            child.response,
            MAX_SITEMAP_BYTES,
          );
          return {
            found: true,
            urls: parseSitemapXml(childXml, originUrl.origin).urls,
          };
        }
        await child.response.body?.cancel().catch(() => undefined);
      } catch {
        // Ignore child sitemap failure
      }
      return { found: true, urls: [] };
    }
  }

  if (seedSite.sitemapPresent && !candidates.includes(defaultSitemap)) {
    candidates.push(defaultSitemap);
  }
  if (candidates.length === 0) return { found: false, urls: [] };

  for (const target of candidates.slice(0, 2)) {
    try {
      const hop = await safeFetch(target, {
        fetcher: options.fetcher,
        timeoutMs: options.timeoutMs,
        maxRedirects: options.maxRedirects,
        userAgent: options.userAgent,
        accept: "application/xml,text/xml,text/plain;q=0.8,*/*;q=0.5",
      });
      if (!hop.response.ok) {
        await hop.response.body?.cancel().catch(() => undefined);
        continue;
      }
      const xml = await readBoundedText(hop.response, MAX_SITEMAP_BYTES);
      if (!/<(?:urlset|sitemapindex)\b/i.test(xml)) continue;
      const parsed = parseSitemapXml(xml, originUrl.origin);
      if (parsed.urls.length > 0) return { found: true, urls: parsed.urls };
      if (parsed.isIndex && parsed.childSitemaps.length > 0) {
        const childHop = await safeFetch(parsed.childSitemaps[0], {
          fetcher: options.fetcher,
          timeoutMs: options.timeoutMs,
          maxRedirects: options.maxRedirects,
          userAgent: options.userAgent,
          accept: "application/xml,text/xml,text/plain;q=0.8,*/*;q=0.5",
        });
        if (childHop.response.ok) {
          const childXml = await readBoundedText(
            childHop.response,
            MAX_SITEMAP_BYTES,
          );
          return {
            found: true,
            urls: parseSitemapXml(childXml, originUrl.origin).urls,
          };
        }
        await childHop.response.body?.cancel().catch(() => undefined);
      }
      return { found: true, urls: [] };
    } catch {
      continue;
    }
  }

  return { found: false, urls: [] };
}

async function fetchSecondaryPage(
  targetUrl: URL,
  origin: string,
  seedSite: SiteFetch,
  options: AuditSiteOptions,
): Promise<{ ok: true; site: SiteFetch } | { ok: false; error: string }> {
  try {
    const hop = await safeFetch(targetUrl, {
      fetcher: options.fetcher,
      timeoutMs: options.timeoutMs,
      maxRedirects: options.maxRedirects,
      userAgent: options.userAgent,
      accept: "text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.5",
    });
    const finalParsed = normalizeUrl(hop.finalUrl);
    if (!finalParsed || finalParsed.origin !== origin) {
      await hop.response.body?.cancel().catch(() => undefined);
      return { ok: false, error: "Redirected off-origin; skipped" };
    }
    if (!hop.response.ok) {
      await hop.response.body?.cancel().catch(() => undefined);
      return { ok: false, error: `HTTP ${hop.response.status}` };
    }
    const mime = hop.response.headers.get("content-type") ?? "";
    if (mime && !/\b(?:text\/html|application\/xhtml\+xml)\b/i.test(mime)) {
      await hop.response.body?.cancel().catch(() => undefined);
      return { ok: false, error: "Response is not an HTML document" };
    }
    const html = await readBoundedText(hop.response, MAX_BODY_BYTES);
    const site: SiteFetch = {
      ...seedSite,
      ok: true,
      status: hop.response.status,
      finalUrl: hop.finalUrl,
      html,
      xRobotsTag: hop.response.headers.get("x-robots-tag"),
      securityHeaders: extractSecurityHeaders(hop.response),
      redirectChain: hop.redirectChain,
      error: null,
    };
    return { ok: true, site };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to fetch page",
    };
  }
}

async function mapBounded<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker(),
  );
  await Promise.all(workers);
  return results;
}

export function analyzeSiteIssues(
  pages: CrawledPageDetail[],
  seedSite: SiteFetch,
): { issues: SiteAuditCrossPageIssue[]; actions: SiteAuditAction[] } {
  const issues: SiteAuditCrossPageIssue[] = [];
  const actions: SiteAuditAction[] = [];

  // 1. noindex pages listed in sitemap.xml
  const noindexInSitemap = pages
    .filter((p) => p.card.noindex && p.card.inSitemap)
    .map((p) => p.card.url);
  if (noindexInSitemap.length > 0) {
    issues.push({
      id: "noindex-in-sitemap",
      severity: "blocker",
      title: "Sitemap contains noindex pages",
      detail: `${noindexInSitemap.length} page(s) are listed in sitemap.xml while also sending noindex directives, creating conflicting indexing signals.`,
      affectedUrls: noindexInSitemap,
    });
    actions.push({
      priority: "P1",
      id: "fix-noindex-sitemap",
      title: "Resolve sitemap.xml vs noindex conflict",
      why: "Remove private URLs from sitemap.xml or remove accidental noindex directives from pages meant to rank.",
      affectedCount: noindexInSitemap.length,
    });
  }

  // 2. Duplicate <title> tags
  const byTitle = new Map<string, string[]>();
  for (const p of pages) {
    if (!p.card.title) continue;
    const key = p.card.title.toLowerCase();
    byTitle.set(key, [...(byTitle.get(key) ?? []), p.card.url]);
  }
  const dupTitleUrls = [...byTitle.values()]
    .filter((urls) => urls.length >= 2)
    .flat();
  if (dupTitleUrls.length > 0) {
    const dupGroups = [...byTitle.entries()].filter(
      ([, urls]) => urls.length >= 2,
    );
    issues.push({
      id: "duplicate-titles",
      severity: "major",
      title: "Duplicate <title> tags across pages",
      detail: `${dupTitleUrls.length} pages share ${dupGroups.length} identical <title> value(s), weakening topic disambiguation for search and AI engines.`,
      affectedUrls: dupTitleUrls,
    });
    actions.push({
      priority: "P1",
      id: "unique-titles",
      title: "Write unique <title> tags for every page",
      why: "Give every URL a distinct topic-specific <title> (30-60 display columns) so Google and AI agents route citations accurately.",
      affectedCount: dupTitleUrls.length,
    });
  }

  // 3. Duplicate meta descriptions
  const byDesc = new Map<string, string[]>();
  for (const p of pages) {
    if (!p.card.metaDescription) continue;
    const key = p.card.metaDescription.toLowerCase();
    byDesc.set(key, [...(byDesc.get(key) ?? []), p.card.url]);
  }
  const dupDescUrls = [...byDesc.values()]
    .filter((urls) => urls.length >= 2)
    .flat();
  if (dupDescUrls.length > 0) {
    issues.push({
      id: "duplicate-descriptions",
      severity: "major",
      title: "Duplicate meta descriptions across pages",
      detail: `${dupDescUrls.length} pages reuse identical meta descriptions instead of page-specific summaries.`,
      affectedUrls: dupDescUrls,
    });
    actions.push({
      priority: "P2",
      id: "unique-descriptions",
      title: "Differentiate meta descriptions per page",
      why: "Tailor each page's meta description (70-160 display columns) to improve SERP snippets and AI summary fidelity.",
      affectedCount: dupDescUrls.length,
    });
  }

  // 4. Missing or mismatched canonicals
  const badCanonicalUrls = pages
    .filter((p) => !p.card.canonicalMatches)
    .map((p) => p.card.url);
  if (badCanonicalUrls.length > 0) {
    const missingCount = pages.filter((p) => p.card.canonicalUrl === null).length;
    const mismatchedCount = badCanonicalUrls.length - missingCount;
    issues.push({
      id: "inconsistent-canonicals",
      severity: mismatchedCount > 0 ? "major" : "minor",
      title: "Missing or inconsistent canonical tags",
      detail: `${missingCount} page(s) lack a canonical tag and ${mismatchedCount} point to a different URL, risking split link equity.`,
      affectedUrls: badCanonicalUrls,
    });
    actions.push({
      priority: mismatchedCount > 0 ? "P1" : "P2",
      id: "standardize-canonicals",
      title: "Standardize self-referencing canonical URLs",
      why: 'Add an absolute self-referencing <link rel="canonical"> on every indexable page.',
      affectedCount: badCanonicalUrls.length,
    });
  }

  // 5. Missing or inconsistent hreflang
  const withHreflang = pages.filter((p) => p.card.hreflangCount > 0);
  const withoutHreflang = pages.filter((p) => p.card.hreflangCount === 0);
  if (withoutHreflang.length > 0) {
    const partial = withHreflang.length > 0;
    issues.push({
      id: "missing-hreflang",
      severity: partial ? "major" : "minor",
      title: partial
        ? "Inconsistent hreflang tags across pages"
        : "Missing hreflang tags across crawled pages",
      detail: partial
        ? `${withHreflang.length} page(s) declare hreflang while ${withoutHreflang.length} omit it; localized pages should reciprocally reference each other.`
        : `None of the ${pages.length} crawled pages declare hreflang tags. Add BCP-47 alternates + x-default if serving multilingual audiences.`,
      affectedUrls: withoutHreflang.map((p) => p.card.url),
    });
    actions.push({
      priority: partial ? "P2" : "P3",
      id: "deploy-hreflang",
      title: "Deploy consistent hreflang & x-default tags",
      why: "Ensure localized routes reciprocally link with valid BCP-47 tags and an x-default fallback.",
      affectedCount: withoutHreflang.length,
    });
  }

  // 6. AI search crawlers blocked
  const blockedPages = pages.filter((p) =>
    p.report.intelligence.aiEcosystem.crawlers.some(
      (c) => c.category === "search" && !c.currentPathAllowed,
    ),
  );
  if (blockedPages.length > 0) {
    issues.push({
      id: "blocked-ai-crawlers",
      severity: "blocker",
      title: "AI search crawlers blocked by robots.txt",
      detail: `AI search crawlers are restricted on ${blockedPages.length} crawled page(s), limiting visibility in ChatGPT Search, Claude, and Perplexity.`,
      affectedUrls: blockedPages.map((p) => p.card.url),
    });
    actions.push({
      priority: "P1",
      id: "update-robots-ai-policy",
      title: "Deploy tiered 2027 AI robots.txt policy",
      why: "Use the Fix Kit search_only robots.txt preset to allow AI search & live agents while governing training bots.",
      affectedCount: blockedPages.length,
    });
  }

  // 7. Missing /llms.txt
  if (!seedSite.llmsTxt) {
    issues.push({
      id: "missing-llms-txt",
      severity: "minor",
      title: "No /llms.txt discovery index found",
      detail:
        "No /llms.txt file was detected at the domain root. Publishing /llms.txt gives AI agents a curated map of your key pages.",
      affectedUrls: pages.slice(0, 1).map((p) => p.card.url),
    });
    actions.push({
      priority: "P2",
      id: "publish-llms-txt",
      title: "Publish /llms.txt at your domain root",
      why: "Deploy the generated Fix Kit llms.txt starter to /llms.txt.",
      affectedCount: pages.length,
    });
  }

  const priorityOrder: Record<AuditPriority, number> = { P1: 0, P2: 1, P3: 2 };
  actions.sort(
    (a, b) =>
      priorityOrder[a.priority] - priorityOrder[b.priority] ||
      b.affectedCount - a.affectedCount,
  );

  return { issues, actions: actions.slice(0, 6) };
}

/**
 * Bounded multi-page SEO + GEO site crawler (`maxPages` clamped 1..10, default 5;
 * sitemap + navigation discovery; concurrency 2) with cross-page conflict detection.
 */
export async function auditSite(
  input: string | URL,
  options: AuditSiteOptions = {},
): Promise<SiteAuditReport> {
  const seedUrl = assertPublicUrl(input);
  const maxPages = clampMaxPages(options.maxPages);
  const concurrency = Math.max(
    1,
    Math.min(4, Math.floor(options.concurrency ?? SITE_AUDIT_DEFAULT_CONCURRENCY)),
  );
  const now = options.now ?? new Date();

  const seedSite = await fetchSiteBundle(seedUrl, {
    fetcher: options.fetcher,
    timeoutMs: options.timeoutMs,
    maxRedirects: options.maxRedirects,
    userAgent: options.userAgent,
    probeLlmsFull: options.probeLlmsFull,
  });

  if (!seedSite.ok) {
    throw new Error(
      `Failed to fetch seed URL (${seedUrl.href}): ${seedSite.error ?? "unknown error"}`,
    );
  }

  const finalOriginUrl = new URL(seedSite.finalUrl);
  const sitemapData = await fetchSitemapUrls(finalOriginUrl, seedSite, options);
  const sitemapKeys = new Set(sitemapData.urls.map(canonicalUrlKey));
  const homepageLinks = discoverPageLinks(seedSite.html ?? "", finalOriginUrl);
  const { selected, discoveredCount } = selectCrawlUrls(
    seedSite.finalUrl,
    homepageLinks,
    sitemapData.urls,
    seedSite.robotsText,
    maxPages,
  );

  const crawled: CrawledPageDetail[] = [];
  const failedPages: { url: string; error: string }[] = [];

  crawled.push(
    buildPageDetail(finalOriginUrl, seedSite, sitemapKeys, {
      purpose: options.purpose,
      now,
    }),
  );

  const secondaryUrls = selected.slice(1);
  if (secondaryUrls.length > 0) {
    const outcomes = await mapBounded(
      secondaryUrls,
      concurrency,
      async (rawHref) => {
        const target = new URL(rawHref);
        const fetched = await fetchSecondaryPage(
          target,
          finalOriginUrl.origin,
          seedSite,
          options,
        );
        if (!fetched.ok) {
          return { ok: false as const, url: rawHref, error: fetched.error };
        }
        return {
          ok: true as const,
          detail: buildPageDetail(target, fetched.site, sitemapKeys, {
            purpose: options.purpose,
            now,
          }),
        };
      },
    );

    const seenFinalKeys = new Set([canonicalUrlKey(seedSite.finalUrl)]);
    for (const outcome of outcomes) {
      if (!outcome.ok) {
        failedPages.push({ url: outcome.url, error: outcome.error });
        continue;
      }
      const key = canonicalUrlKey(outcome.detail.card.url);
      if (seenFinalKeys.has(key)) continue;
      seenFinalKeys.add(key);
      crawled.push(outcome.detail);
    }
  }

  const avgGeo = roundOne(
    crawled.reduce((sum, item) => sum + item.card.geoScore, 0) / crawled.length,
  );
  const avgSeo = roundOne(
    crawled.reduce((sum, item) => sum + item.card.seoScore, 0) / crawled.length,
  );
  const avgReadiness = roundOne(
    crawled.reduce((sum, item) => sum + item.card.readinessScore, 0) /
      crawled.length,
  );
  const overallScore = roundOne((avgGeo + avgSeo) / 2);
  const { issues, actions } = analyzeSiteIssues(crawled, seedSite);

  return {
    seedUrl: seedSite.finalUrl,
    host: finalOriginUrl.hostname.toLowerCase(),
    auditedAt: now.toISOString(),
    analysis: "deterministic",
    tokenUsage: 0,
    maxPages,
    pagesDiscovered: discoveredCount,
    pagesScanned: crawled.length,
    sitemapFound: sitemapData.found || seedSite.sitemapPresent,
    sitemapUrlCount: sitemapData.urls.length,
    avgGeo,
    avgSeo,
    avgReadiness,
    overallScore,
    overallGrade: gradeForScore(overallScore),
    pages: crawled.map((c) => c.card),
    failedPages,
    issues,
    actions,
  };
}
