import { parse, type HTMLElement } from "node-html-parser";
import type { AuditContext } from "./context.js";
import { isExplicitlyHidden, type ParsedPage } from "./html.js";
import type { AuditIntelligence } from "./intelligence.js";
import { collapseWhitespace, truncateClean } from "./text.js";
import type { PagePurposeId } from "./types.js";
import { normalizeUrl } from "./url.js";

export type FixKitLanguage = "text" | "json" | "html";
export type RobotsPolicyPreset = "search_only" | "allow_all";

export interface FixKitArtifact {
  id: "llms-txt" | "robots-txt" | "json-ld" | "meta-head";
  title: string;
  filename: string;
  language: FixKitLanguage;
  summary: string;
  whyItMatters: string;
  code: string;
  /** Pure formatted JSON string for JSON-LD artifacts (XSS-escaped). */
  rawJson?: string;
}

export interface RobotsPresetArtifact extends FixKitArtifact {
  id: "robots-txt";
  preset: RobotsPolicyPreset;
  presetLabel: string;
  presetDescription: string;
}

export interface RobotsFixKitArtifact extends FixKitArtifact {
  id: "robots-txt";
  defaultPreset: RobotsPolicyPreset;
  presets: Record<RobotsPolicyPreset, RobotsPresetArtifact>;
}

export interface FixKit {
  version: "fix-kit-v1";
  generatedFor: string;
  host: string;
  detectedPurpose: PagePurposeId;
  artifacts: {
    llmsTxt: FixKitArtifact;
    robotsTxt: RobotsFixKitArtifact;
    jsonLd: FixKitArtifact;
    metaHead: FixKitArtifact;
  };
}

export const AI_SEARCH_BOTS = [
  "OAI-SearchBot",
  "Claude-SearchBot",
  "PerplexityBot",
  "Googlebot",
  "Bingbot",
] as const;

export const AI_USER_AGENT_BOTS = [
  "ChatGPT-User",
  "Claude-User",
  "Perplexity-User",
  "MistralAI-User",
] as const;

export const AI_TRAINING_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "Meta-ExternalAgent",
] as const;

interface DiscoveredLink {
  url: string;
  label: string;
  priority: number;
}

interface ExtractedFaq {
  question: string;
  answer: string;
}

interface HreflangPair {
  hreflang: string;
  href: string;
}

interface ExtractedPageSignals {
  finalUrl: string;
  origin: string;
  host: string;
  pathname: string;
  siteName: string;
  title: string | null;
  description: string | null;
  canonical: string | null;
  lang: string | null;
  inferredLang: string;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  ogType: string | null;
  ogSiteName: string | null;
  twitterCard: string | null;
  hasViewport: boolean;
  hreflangs: HreflangPair[];
  headings: { level: number; text: string }[];
  links: DiscoveredLink[];
  faqs: ExtractedFaq[];
  sameAs: string[];
  author: string | null;
  datePublished: string | null;
  dateModified: string | null;
  sitemaps: string[];
  sitemapPresent: boolean;
  preservedPrivatePaths: string[];
  purpose: PagePurposeId;
}

const SKIP_PATH_RE =
  /^\/api(?:\/|$)|(?:^|\/)(?:wp-admin|wp-login|admin|login|logout|sign[-_]?out|sign[-_]?in|auth|account|cart|checkout|delete|remove|unsubscribe|reset|activate|confirm|download|feed)(?:[./_-]|$)/i;

const BINARY_EXT_RE =
  /\.(?:pdf|zip|gz|tar|xml|json|txt|csv|png|jpe?g|webp|svg|gif|ico|mp4|mp3|wav|woff2?|ttf|eot|css|js|map)$/i;

const QUESTION_LEAD_RE =
  /^(?:what|how|why|when|where|who|which|can|does|do|is|are|will|should|如何|怎麼|怎樣|點樣|邊個|什麼|甚麼|為何|為什麼|多久|多少|是否|能否|可以)\b/i;

export function escapeHtml(value: string): string {
  return collapseWhitespace(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Serializes JSON safely for embedding inside `<script type="application/ld+json">`.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 to prevent `</script>` breakouts while
 * remaining 100% valid RFC 8259 JSON.
 */
export function safeJsonLdStringify(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function sanitizeMarkdownText(value: string): string {
  return collapseWhitespace(value).replace(/[\[\]]/g, (ch) =>
    ch === "[" ? "(" : ")",
  );
}

function sanitizeHttpUrl(
  raw: string | null | undefined,
  base?: string,
): string | null {
  if (!raw) return null;
  try {
    const resolved = base ? new URL(raw.trim(), base) : new URL(raw.trim());
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    if (resolved.username || resolved.password) return null;
    resolved.hash = "";
    return resolved.href;
  } catch {
    return null;
  }
}

function hostToBrand(host: string): string {
  const bare = host.toLowerCase().replace(/^www\./, "");
  const label = bare.split(".")[0] || bare;
  return label
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function labelFromPathname(pathname: string): string {
  const segments = pathname
    .split("/")
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    })
    .filter(Boolean);
  if (segments.length === 0) return "Home";
  const last = segments[segments.length - 1].replace(/\.[a-z0-9]+$/i, "");
  return (
    collapseWhitespace(
      last.replace(/[-_]+/g, " ").replace(/\b[a-z]/g, (ch) => ch.toUpperCase()),
    ) || "Page"
  );
}

function detectCjkRatio(text: string): number {
  const clean = text.replace(/\s+/g, "");
  if (!clean) return 0;
  const cjk = clean.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g)?.length ?? 0;
  return cjk / clean.length;
}

function inferLanguage(
  lang: string | null,
  host: string,
  sampleText: string,
): string {
  if (lang) {
    const clean = collapseWhitespace(lang);
    if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(clean)) return clean;
  }
  if (detectCjkRatio(sampleText) >= 0.12) {
    if (host.endsWith(".hk") || /香港|港幣|點樣|邊個/.test(sampleText)) {
      return "zh-HK";
    }
    if (host.endsWith(".tw") || /台灣|臺灣|新台幣/.test(sampleText)) {
      return "zh-TW";
    }
    return "zh-Hant";
  }
  return "en";
}

function extractSiteName(
  jsonLdName: string | null,
  ogSiteName: string | null,
  title: string | null,
  h1: string | null,
  host: string,
): string {
  const candidates = [jsonLdName, ogSiteName];
  if (title) {
    const parts = title
      .split(/\s*[|｜—–]\s*|\s+-\s+/)
      .map((p) => collapseWhitespace(p))
      .filter((p) => p.length >= 2 && p.length <= 48);
    if (parts.length >= 2) {
      const sorted = [...parts].sort((a, b) => a.length - b.length);
      candidates.push(sorted[0]);
    } else if (parts.length === 1) {
      candidates.push(parts[0]);
    }
  }
  if (h1 && h1.length <= 50) candidates.push(h1);
  for (const candidate of candidates) {
    if (!candidate) continue;
    const clean = collapseWhitespace(candidate);
    if (clean.length >= 2 && !/^(?:home|index|blog|welcome|首頁|主頁)$/i.test(clean)) {
      return truncateClean(clean, 60);
    }
  }
  return hostToBrand(host);
}

function extractJsonLdMetadata(root: ReturnType<typeof parse>) {
  let orgName: string | null = null;
  const sameAsSet = new Set<string>();
  let author: string | null = null;
  let datePublished: string | null = null;
  let dateModified: string | null = null;
  const faqs: ExtractedFaq[] = [];

  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed: unknown = JSON.parse(script.text);
      const visit = (node: unknown) => {
        if (Array.isArray(node)) {
          node.forEach(visit);
          return;
        }
        if (typeof node !== "object" || node === null) return;
        const obj = node as Record<string, unknown>;
        const rawTypes = obj["@type"];
        const types =
          typeof rawTypes === "string"
            ? [rawTypes]
            : Array.isArray(rawTypes)
              ? rawTypes.filter((v): v is string => typeof v === "string")
              : [];

        if (
          !orgName &&
          types.some((t) =>
            /^(?:Organization|WebSite|Corporation|LocalBusiness)$/i.test(t),
          ) &&
          typeof obj.name === "string" &&
          obj.name.trim()
        ) {
          orgName = collapseWhitespace(obj.name);
        }

        if (obj.sameAs) {
          const list = Array.isArray(obj.sameAs) ? obj.sameAs : [obj.sameAs];
          for (const item of list) {
            if (typeof item === "string") {
              const safe = sanitizeHttpUrl(item);
              if (safe) sameAsSet.add(safe);
            }
          }
        }

        if (!author && obj.author) {
          if (typeof obj.author === "string" && obj.author.trim()) {
            author = collapseWhitespace(obj.author);
          } else if (
            typeof obj.author === "object" &&
            obj.author !== null &&
            typeof (obj.author as Record<string, unknown>).name === "string"
          ) {
            author = collapseWhitespace(
              String((obj.author as Record<string, unknown>).name),
            );
          }
        }

        if (
          !datePublished &&
          typeof obj.datePublished === "string" &&
          obj.datePublished.trim()
        ) {
          datePublished = collapseWhitespace(obj.datePublished);
        }
        if (
          !dateModified &&
          typeof obj.dateModified === "string" &&
          obj.dateModified.trim()
        ) {
          dateModified = collapseWhitespace(obj.dateModified);
        }

        if (types.includes("FAQPage") && Array.isArray(obj.mainEntity)) {
          for (const entry of obj.mainEntity) {
            if (typeof entry !== "object" || entry === null) continue;
            const q = entry as Record<string, unknown>;
            const question =
              typeof q.name === "string" ? collapseWhitespace(q.name) : "";
            const accepted = q.acceptedAnswer as
              | Record<string, unknown>
              | undefined;
            const answer =
              accepted && typeof accepted.text === "string"
                ? collapseWhitespace(accepted.text)
                : "";
            if (question.length >= 5 && answer.length >= 10) {
              faqs.push({
                question: truncateClean(question, 200),
                answer: truncateClean(answer, 500),
              });
            }
          }
        }

        if (obj["@graph"]) visit(obj["@graph"]);
      };
      visit(parsed);
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  return {
    orgName,
    sameAs: [...sameAsSet].slice(0, 8),
    author,
    datePublished,
    dateModified,
    faqs,
  };
}

function extractHtmlFaqs(
  root: ReturnType<typeof parse>,
  existing: ExtractedFaq[],
): ExtractedFaq[] {
  const seen = new Set(existing.map((f) => f.question.toLowerCase()));
  const out = [...existing];
  const push = (question: string, answer: string) => {
    const q = truncateClean(question, 200);
    const a = truncateClean(answer, 500);
    if (q.length < 5 || a.length < 15) return;
    const key = q.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ question: q, answer: a });
  };

  const main = root.querySelector("main") ?? root.querySelector("body") ?? root;

  for (const details of main.querySelectorAll("details")) {
    if (out.length >= 8) break;
    const summary = details.querySelector("summary");
    if (!summary) continue;
    const q = collapseWhitespace(summary.text);
    const full = collapseWhitespace(details.text);
    const a = collapseWhitespace(full.startsWith(q) ? full.slice(q.length) : full);
    if (q.length >= 5 && a.length >= 15) push(q, a);
  }

  for (const dl of main.querySelectorAll("dl")) {
    if (out.length >= 8) break;
    let currentQ = "";
    for (const child of dl.childNodes) {
      if (!(child instanceof Object) || !("rawTagName" in child)) continue;
      const el = child as HTMLElement;
      const tag = (el.rawTagName ?? "").toLowerCase();
      if (tag === "dt") currentQ = collapseWhitespace(el.text);
      else if (tag === "dd" && currentQ) {
        if (/[?？]$/.test(currentQ) || QUESTION_LEAD_RE.test(currentQ)) {
          push(currentQ, el.text);
        }
        currentQ = "";
      }
    }
  }

  const headingTags = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
  const walkChildren = (container: HTMLElement) => {
    const children = container.childNodes.filter(
      (node): node is HTMLElement =>
        typeof node === "object" &&
        node !== null &&
        "rawTagName" in node &&
        Boolean((node as HTMLElement).rawTagName),
    );
    for (let i = 0; i < children.length && out.length < 8; i += 1) {
      const node = children[i];
      const tag = node.rawTagName.toLowerCase();
      if (tag === "h2" || tag === "h3" || tag === "h4") {
        const q = collapseWhitespace(node.text);
        if (/[?？]$/.test(q) || QUESTION_LEAD_RE.test(q)) {
          const answers: string[] = [];
          for (let j = i + 1; j < children.length; j += 1) {
            const nextTag = children[j].rawTagName.toLowerCase();
            if (headingTags.has(nextTag)) break;
            if (
              nextTag === "p" ||
              nextTag === "div" ||
              nextTag === "ul" ||
              nextTag === "ol"
            ) {
              const txt = collapseWhitespace(children[j].text);
              if (txt.length >= 12) answers.push(txt);
              if (answers.join(" ").length >= 360) break;
            }
          }
          if (answers.length > 0) push(q, answers.join(" "));
        }
      } else if (["section", "article", "div", "main"].includes(tag)) {
        walkChildren(node);
      }
    }
  };
  walkChildren(main);

  return out.slice(0, 8);
}

function extractSameOriginLinks(
  root: ReturnType<typeof parse>,
  finalUrl: URL,
): DiscoveredLink[] {
  const byUrl = new Map<string, DiscoveredLink>();

  const record = (node: HTMLElement, priority: number) => {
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
      resolved = new URL(rawHref, finalUrl);
    } catch {
      return;
    }
    const normalized = normalizeUrl(resolved.href);
    if (!normalized || normalized.origin !== finalUrl.origin || normalized.search) {
      return;
    }
    let decodedPath = normalized.pathname;
    try {
      decodedPath = decodeURIComponent(normalized.pathname);
    } catch {
      // Keep raw pathname
    }
    if (SKIP_PATH_RE.test(decodedPath) || BINARY_EXT_RE.test(decodedPath)) {
      return;
    }

    const canonicalKey =
      normalized.pathname.length > 1 && normalized.pathname.endsWith("/")
        ? `${normalized.origin}${normalized.pathname.slice(0, -1)}`
        : normalized.href;

    const rawLabel =
      collapseWhitespace(node.text) ||
      collapseWhitespace(node.getAttribute("aria-label") ?? "") ||
      collapseWhitespace(node.getAttribute("title") ?? "");
    const label =
      rawLabel.length >= 2 && rawLabel.length <= 80
        ? rawLabel
        : labelFromPathname(normalized.pathname);

    const existing = byUrl.get(canonicalKey);
    if (!existing || priority > existing.priority) {
      byUrl.set(canonicalKey, {
        url: normalized.href,
        label: sanitizeMarkdownText(label),
        priority,
      });
    }
  };

  for (const node of root.querySelectorAll("nav a[href], header a[href]")) {
    record(node, 3);
  }
  for (const node of root.querySelectorAll("main a[href], article a[href]")) {
    record(node, 2);
  }
  for (const node of root.querySelectorAll("a[href]")) record(node, 1);

  return [...byUrl.values()]
    .sort((a, b) => b.priority - a.priority || a.url.length - b.url.length)
    .slice(0, 12);
}

function extractPreservedRobotsRules(robotsText: string | null): {
  sitemaps: string[];
  privatePaths: string[];
} {
  if (!robotsText) return { sitemaps: [], privatePaths: [] };
  const sitemaps = new Set<string>();
  const privatePaths = new Set<string>();
  let inWildcard = false;
  let seenRule = false;

  for (const rawLine of robotsText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "sitemap") {
      const safe = sanitizeHttpUrl(value);
      if (safe) sitemaps.add(safe);
    } else if (field === "user-agent") {
      if (seenRule) {
        inWildcard = false;
        seenRule = false;
      }
      if (value === "*") inWildcard = true;
    } else if (field === "disallow" || field === "allow") {
      seenRule = true;
      if (
        inWildcard &&
        field === "disallow" &&
        value.startsWith("/") &&
        value !== "/" &&
        !/[\s\r\n]/.test(value) &&
        value.length <= 120
      ) {
        privatePaths.add(value);
      }
    }
  }

  return {
    sitemaps: [...sitemaps].slice(0, 5),
    privatePaths: [...privatePaths].slice(0, 12),
  };
}

function extractSignals(
  ctx: AuditContext,
  intelligence?: AuditIntelligence,
): ExtractedPageSignals {
  const finalUrlObj = new URL(ctx.fetch.finalUrl);
  const root = parse(ctx.fetch.html ?? "");
  const jsonLdMeta = extractJsonLdMetadata(root);

  const metaContent = (selector: string): string | null => {
    const v = root.querySelector(selector)?.getAttribute("content");
    return v && collapseWhitespace(v) ? collapseWhitespace(v) : null;
  };

  const ogTitle = metaContent('meta[property="og:title"]');
  const ogDescription = metaContent('meta[property="og:description"]');
  const ogImage = sanitizeHttpUrl(
    metaContent('meta[property="og:image"]'),
    finalUrlObj.href,
  );
  const ogType = metaContent('meta[property="og:type"]');
  const ogSiteName = metaContent('meta[property="og:site_name"]');
  const twitterCard = metaContent('meta[name="twitter:card"]');
  const metaAuthor = metaContent('meta[name="author"]');
  const hasViewport = Boolean(root.querySelector('meta[name="viewport"]'));

  const hreflangs: HreflangPair[] = [];
  const seenHreflang = new Set<string>();
  for (const link of root.querySelectorAll('link[rel="alternate"][hreflang]')) {
    const code = collapseWhitespace(link.getAttribute("hreflang") ?? "");
    const href = sanitizeHttpUrl(link.getAttribute("href"), finalUrlObj.href);
    if (
      code &&
      href &&
      /^[a-z0-9-]+$/i.test(code) &&
      !seenHreflang.has(code.toLowerCase())
    ) {
      seenHreflang.add(code.toLowerCase());
      hreflangs.push({ hreflang: code, href });
    }
  }

  for (const node of root.querySelectorAll("script, style, noscript, template")) {
    node.remove();
  }
  for (const node of root.querySelectorAll("[hidden], [aria-hidden], [style]")) {
    if (isExplicitlyHidden(node)) node.remove();
  }

  const links = extractSameOriginLinks(root, finalUrlObj);
  const intelFaqs: ExtractedFaq[] = (
    intelligence?.seo2027.citationSignals.faqItems ?? []
  ).map((item) => ({
    question: truncateClean(item.question, 200),
    answer: truncateClean(item.answer, 500),
  }));
  const faqs = extractHtmlFaqs(root, [...jsonLdMeta.faqs, ...intelFaqs]);

  const { sitemaps: robotsSitemaps, privatePaths } = extractPreservedRobotsRules(
    ctx.fetch.robotsText,
  );
  const sitemaps = [
    ...new Set([
      ...robotsSitemaps,
      ...(intelligence?.aiEcosystem.sitemapsInRobots ?? [])
        .map((u) => sanitizeHttpUrl(u))
        .filter((u): u is string => u !== null),
    ]),
  ].slice(0, 5);

  const sameAs = [
    ...new Set([
      ...jsonLdMeta.sameAs,
      ...(intelligence?.seo2027.entityGraph.sameAsLinks ?? [])
        .map((u) => sanitizeHttpUrl(u))
        .filter((u): u is string => u !== null),
    ]),
  ].slice(0, 8);

  const page: ParsedPage = ctx.page;
  const h1 = page.headings.find((h) => h.level === 1)?.text ?? null;
  const firstSubstantiveP =
    page.paragraphs.find((p) => p.length >= 30) ?? page.paragraphs[0] ?? null;

  const title = page.title ? collapseWhitespace(page.title) : null;
  const description =
    (page.metaDescription ? collapseWhitespace(page.metaDescription) : null) ??
    ogDescription ??
    (firstSubstantiveP ? truncateClean(firstSubstantiveP, 160) : null);

  const canonical = sanitizeHttpUrl(page.canonical, finalUrlObj.href);
  const siteName = extractSiteName(
    jsonLdMeta.orgName,
    ogSiteName,
    title,
    h1,
    finalUrlObj.hostname,
  );
  const sampleText = [title ?? "", description ?? "", page.text.slice(0, 600)].join(
    " ",
  );
  const inferredLang = inferLanguage(page.lang, finalUrlObj.hostname, sampleText);

  return {
    finalUrl: finalUrlObj.href,
    origin: finalUrlObj.origin,
    host: finalUrlObj.hostname.toLowerCase(),
    pathname: finalUrlObj.pathname,
    siteName,
    title,
    description,
    canonical,
    lang: page.lang ? collapseWhitespace(page.lang) : null,
    inferredLang,
    ogTitle,
    ogDescription,
    ogImage,
    ogType,
    ogSiteName,
    twitterCard,
    hasViewport,
    hreflangs,
    headings: page.headings.slice(0, 12),
    links,
    faqs,
    sameAs,
    author:
      jsonLdMeta.author ??
      metaAuthor ??
      intelligence?.seo2027.entityGraph.author.names[0] ??
      null,
    datePublished:
      jsonLdMeta.datePublished ??
      intelligence?.seo2027.entityGraph.freshness.datePublished ??
      null,
    dateModified:
      jsonLdMeta.dateModified ??
      intelligence?.seo2027.entityGraph.freshness.dateModified ??
      null,
    sitemaps,
    sitemapPresent: ctx.fetch.sitemapPresent,
    preservedPrivatePaths: privatePaths,
    purpose: ctx.purpose.type,
  };
}

function buildLlmsTxtArtifact(s: ExtractedPageSignals): FixKitArtifact {
  const lines: string[] = [];
  const description =
    s.description ??
    `Official website and public documentation for ${s.siteName} (${s.host}).`;

  lines.push(`# ${sanitizeMarkdownText(s.siteName)}`);
  lines.push("");
  lines.push(`> ${sanitizeMarkdownText(truncateClean(description, 220))}`);
  lines.push("");
  lines.push("## Key Pages");
  lines.push("");

  const pageEntries: { label: string; url: string; note?: string }[] = [];
  const seenUrls = new Set<string>();
  const normKey = (u: string) => u.replace(/\/$/, "");

  const mainLabel = sanitizeMarkdownText(
    truncateClean(
      s.title ?? s.headings.find((h) => h.level === 1)?.text ?? s.siteName,
      70,
    ),
  );
  pageEntries.push({
    label: mainLabel,
    url: s.finalUrl,
    note: s.description
      ? sanitizeMarkdownText(truncateClean(s.description, 110))
      : undefined,
  });
  seenUrls.add(normKey(s.finalUrl));

  for (const link of s.links) {
    const key = normKey(link.url);
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    pageEntries.push({ label: link.label, url: link.url });
  }

  for (const entry of pageEntries.slice(0, 12)) {
    const suffix = entry.note ? `: ${entry.note}` : "";
    lines.push(`- [${entry.label}](${entry.url})${suffix}`);
  }

  const h2s = s.headings
    .filter((h) => h.level === 2 && h.text.length >= 2)
    .map((h) => sanitizeMarkdownText(truncateClean(h.text, 80)))
    .filter((txt, idx, arr) => arr.indexOf(txt) === idx)
    .slice(0, 8);

  if (h2s.length > 0) {
    lines.push("");
    lines.push("## Key Topics");
    lines.push("");
    for (const heading of h2s) lines.push(`- ${heading}`);
  }

  lines.push("");
  lines.push("## Optional");
  lines.push("");
  const sitemapUrl = s.sitemaps[0] ?? `${s.origin}/sitemap.xml`;
  lines.push(
    `- [XML Sitemap](${sitemapUrl}): Full index of public URLs on ${s.host}`,
  );
  lines.push(
    `- [Robots Policy](${s.origin}/robots.txt): Crawler and AI agent access policy`,
  );

  return {
    id: "llms-txt",
    title: "llms.txt AI Discovery Index",
    filename: "llms.txt",
    language: "text",
    summary: `Ready-to-deploy llms.txt built from ${s.host}'s title, summary, and ${pageEntries.length} discovered same-origin page(s).`,
    whyItMatters:
      "AI search engines and live agents read /llms.txt to map authoritative brand summaries and core pages without scraping navigation boilerplate.",
    code: `${lines.join("\n")}\n`,
  };
}

function buildRobotsPresetCode(
  s: ExtractedPageSignals,
  preset: RobotsPolicyPreset,
): string {
  const lines: string[] = [];
  if (preset === "search_only") {
    lines.push(
      "# CiteDock 2027 AI Policy: Allow AI Search & Live Agents, Block Model Training",
    );
    lines.push(`# Generated for: ${s.finalUrl}`);
    lines.push("");
    lines.push("# 1. AI Search & Citation Crawlers (Allowed)");
    for (const bot of AI_SEARCH_BOTS) lines.push(`User-agent: ${bot}`);
    lines.push("Allow: /");
    lines.push("");
    lines.push("# 2. User-Triggered Live AI Agents (Allowed)");
    for (const bot of AI_USER_AGENT_BOTS) lines.push(`User-agent: ${bot}`);
    lines.push("Allow: /");
    lines.push("");
    lines.push("# 3. AI Model Training Crawlers (Blocked)");
    for (const bot of AI_TRAINING_BOTS) lines.push(`User-agent: ${bot}`);
    lines.push("Disallow: /");
    lines.push("");
    lines.push("# 4. Default Crawlers & 2027 Content-Signal Policy");
    lines.push("User-agent: *");
    lines.push("Content-Signal: search=yes, ai-input=yes, ai-train=no");
    for (const priv of s.preservedPrivatePaths) lines.push(`Disallow: ${priv}`);
    lines.push("Allow: /");
  } else {
    lines.push(
      "# CiteDock 2027 AI Policy: Open AI Discovery (Search, Agents & Training Allowed)",
    );
    lines.push(`# Generated for: ${s.finalUrl}`);
    lines.push("");
    lines.push("# 1. AI Search, Live User Agents & Training Crawlers (Allowed)");
    for (const bot of [
      ...AI_SEARCH_BOTS,
      ...AI_USER_AGENT_BOTS,
      ...AI_TRAINING_BOTS,
    ]) {
      lines.push(`User-agent: ${bot}`);
    }
    lines.push("Allow: /");
    lines.push("");
    lines.push("# 2. Default Crawlers & 2027 Content-Signal Policy");
    lines.push("User-agent: *");
    lines.push("Content-Signal: search=yes, ai-input=yes, ai-train=yes");
    for (const priv of s.preservedPrivatePaths) lines.push(`Disallow: ${priv}`);
    lines.push("Allow: /");
  }

  lines.push("");
  if (s.sitemaps.length > 0) {
    for (const sm of s.sitemaps) lines.push(`Sitemap: ${sm}`);
  } else {
    lines.push(`Sitemap: ${s.origin}/sitemap.xml`);
  }

  return `${lines.join("\n")}\n`;
}

function buildRobotsTxtArtifact(s: ExtractedPageSignals): RobotsFixKitArtifact {
  const searchOnly: RobotsPresetArtifact = {
    id: "robots-txt",
    preset: "search_only",
    presetLabel: "Allow AI Search & Agents, Block Training",
    presetDescription:
      "Allows AI search & user-triggered agents to cite your pages while disallowing model training bots (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, Meta-ExternalAgent).",
    title: "robots.txt 2027 AI Crawler Policy",
    filename: "robots.txt",
    language: "text",
    summary:
      "Separates AI search & live agent access from model training crawlers, preserves existing Sitemap/private paths, and declares Content-Signal preferences.",
    whyItMatters:
      "Blanket AI blocks remove your brand from ChatGPT Search, Claude, and Perplexity citations. Tiered rules protect training rights without sacrificing AI search visibility.",
    code: buildRobotsPresetCode(s, "search_only"),
  };

  const allowAll: RobotsPresetArtifact = {
    id: "robots-txt",
    preset: "allow_all",
    presetLabel: "Open AI Discovery",
    presetDescription:
      "Welcomes all 14 AI search, live user agent, and discovery crawlers alongside your Sitemap to maximize cross-engine discoverability.",
    title: "robots.txt 2027 AI Policy (Open Discovery)",
    filename: "robots.txt",
    language: "text",
    summary:
      "Explicitly welcomes all 14 AI search, live agent, and training crawlers with open Content-Signal directives and preserved Sitemap URLs.",
    whyItMatters:
      "For public documentation, media, and open-source hubs prioritizing maximum reach, explicit Allow rules prevent ambiguous crawler blocks.",
    code: buildRobotsPresetCode(s, "allow_all"),
  };

  return {
    ...searchOnly,
    defaultPreset: "search_only",
    presets: {
      search_only: searchOnly,
      allow_all: allowAll,
    },
  };
}

function buildJsonLdArtifact(s: ExtractedPageSignals): FixKitArtifact {
  const canonicalUrl = s.canonical ?? s.finalUrl;
  const orgId = `${s.origin}/#organization`;
  const websiteId = `${s.origin}/#website`;
  const webpageId = `${canonicalUrl}#webpage`;

  const title =
    s.title ?? s.headings.find((h) => h.level === 1)?.text ?? s.siteName;
  const description =
    s.description ?? `Official page for ${s.siteName} on ${s.host}.`;

  const organizationNode: Record<string, unknown> = {
    "@type": "Organization",
    "@id": orgId,
    name: s.siteName,
    url: `${s.origin}/`,
  };
  if (s.ogImage) organizationNode.logo = s.ogImage;
  if (s.sameAs.length > 0) organizationNode.sameAs = s.sameAs;

  const websiteNode: Record<string, unknown> = {
    "@type": "WebSite",
    "@id": websiteId,
    url: `${s.origin}/`,
    name: s.siteName,
    inLanguage: s.inferredLang,
    publisher: { "@id": orgId },
  };

  const webpageNode: Record<string, unknown> = {
    "@type": "WebPage",
    "@id": webpageId,
    url: canonicalUrl,
    name: title,
    description,
    inLanguage: s.inferredLang,
    isPartOf: { "@id": websiteId },
    about: { "@id": orgId },
  };
  if (s.datePublished) webpageNode.datePublished = s.datePublished;
  if (s.dateModified) webpageNode.dateModified = s.dateModified;
  if (s.ogImage) {
    webpageNode.primaryImageOfPage = { "@type": "ImageObject", url: s.ogImage };
  }

  const graph: Record<string, unknown>[] = [
    organizationNode,
    websiteNode,
    webpageNode,
  ];
  const addedTypes: string[] = ["Organization", "WebSite", "WebPage"];

  if (s.purpose === "article") {
    const articleNode: Record<string, unknown> = {
      "@type": "Article",
      "@id": `${canonicalUrl}#article`,
      headline: truncateClean(title, 110),
      description,
      inLanguage: s.inferredLang,
      mainEntityOfPage: { "@id": webpageId },
      publisher: { "@id": orgId },
      author: s.author ? { "@type": "Person", name: s.author } : { "@id": orgId },
    };
    if (s.datePublished) articleNode.datePublished = s.datePublished;
    if (s.dateModified) articleNode.dateModified = s.dateModified;
    if (s.ogImage) articleNode.image = s.ogImage;
    graph.push(articleNode);
    addedTypes.push("Article");
  } else if (s.purpose === "product") {
    const productNode: Record<string, unknown> = {
      "@type": "Product",
      "@id": `${canonicalUrl}#product`,
      name: truncateClean(title, 110),
      description,
      url: canonicalUrl,
      brand: { "@id": orgId },
    };
    if (s.ogImage) productNode.image = s.ogImage;
    graph.push(productNode);
    addedTypes.push("Product");
  } else if (s.purpose === "tool") {
    graph.push({
      "@type": "WebApplication",
      "@id": `${canonicalUrl}#webapp`,
      name: truncateClean(title, 110),
      description,
      url: canonicalUrl,
      applicationCategory: "UtilityApplication",
      operatingSystem: "Any",
      provider: { "@id": orgId },
    });
    addedTypes.push("WebApplication");
  }

  if (s.faqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${canonicalUrl}#faq`,
      isPartOf: { "@id": webpageId },
      mainEntity: s.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    });
    addedTypes.push("FAQPage");
  }

  const rawJson = safeJsonLdStringify({
    "@context": "https://schema.org",
    "@graph": graph,
  });
  const code = `<script type="application/ld+json">\n${rawJson}\n</script>\n`;

  return {
    id: "json-ld",
    title: "JSON-LD Linked Entity @graph Schema",
    filename: "schema-graph.json",
    language: "json",
    summary: `Linked @graph schema (${addedTypes.join(" + ")})${s.faqs.length > 0 ? ` with ${s.faqs.length} extracted FAQ Q&As` : ""}, XSS-escaped and ready for <head>.`,
    whyItMatters:
      "Connecting Organization, WebSite, WebPage, and content entities via @id anchors disambiguates your brand in Knowledge Graphs and AI retrieval pipelines.",
    code,
    rawJson,
  };
}

function buildHreflangPatchLines(s: ExtractedPageSignals): string[] {
  const canonicalUrl = s.canonical ?? s.finalUrl;

  if (s.hreflangs.length > 0) {
    const entries = [...s.hreflangs];
    const codes = new Set(entries.map((e) => e.hreflang.toLowerCase()));
    if (!codes.has(s.inferredLang.toLowerCase())) {
      entries.push({ hreflang: s.inferredLang, href: canonicalUrl });
    }
    if (!codes.has("x-default")) {
      entries.push({ hreflang: "x-default", href: canonicalUrl });
    }
    return entries.map(
      (entry) =>
        `<link rel="alternate" hreflang="${escapeHtml(entry.hreflang)}" href="${escapeHtml(entry.href)}" />`,
    );
  }

  const normalizedPath = s.pathname === "/" ? "/" : s.pathname;
  const cleanSuffix =
    normalizedPath.replace(/^\/(?:en|zh|zh-hk|zh-tw|zh-hant)(?=\/|$)/i, "") ||
    "/";
  const isZh = /^zh\b/i.test(s.inferredLang);
  const enUrl = isZh
    ? `${s.origin}/en${cleanSuffix === "/" ? "/" : cleanSuffix}`
    : canonicalUrl;
  const zhHantUrl = isZh
    ? canonicalUrl
    : `${s.origin}/zh-hant${cleanSuffix === "/" ? "/" : cleanSuffix}`;

  return [
    "<!-- Bilingual hreflang: update alternate URLs to match your live localized routes -->",
    `<link rel="alternate" hreflang="en" href="${escapeHtml(enUrl)}" />`,
    `<link rel="alternate" hreflang="zh-Hant" href="${escapeHtml(zhHantUrl)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalUrl)}" />`,
  ];
}

function buildMetaHeadArtifact(s: ExtractedPageSignals): FixKitArtifact {
  const canonicalUrl = s.canonical ?? s.finalUrl;
  const suggestedTitle = truncateClean(
    s.title && s.title.length >= 15
      ? s.title
      : s.headings.find((h) => h.level === 1)?.text
        ? `${s.headings.find((h) => h.level === 1)!.text} | ${s.siteName}`
        : `${s.siteName} — ${s.host}`,
    60,
  );
  const suggestedDesc = truncateClean(
    s.description ??
      `${s.siteName}: clear overview, key services, and official public information on ${s.host}.`,
    155,
  );
  const ogType =
    s.ogType ??
    (s.purpose === "article"
      ? "article"
      : s.purpose === "product"
        ? "product"
        : "website");
  const ogImageUrl = s.ogImage ?? `${s.origin}/og-image.png`;

  const gaps: string[] = [];
  if (!s.title || s.title.length < 15 || s.title.length > 65) gaps.push("title");
  if (!s.description || s.description.length < 50) gaps.push("meta description");
  if (!s.canonical) gaps.push("canonical");
  if (!s.ogTitle || !s.ogDescription || !s.ogImage) gaps.push("Open Graph");
  if (!s.twitterCard) gaps.push("Twitter Card");
  if (s.hreflangs.length === 0) gaps.push("bilingual hreflang");

  const lines: string[] = [
    `<!-- CiteDock 2027 SEO, Social Card & Bilingual hreflang Head Patch for ${escapeHtml(s.host)} -->`,
    `<title>${escapeHtml(suggestedTitle)}</title>`,
    `<meta name="description" content="${escapeHtml(suggestedDesc)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
  ];

  if (!s.hasViewport) {
    lines.push(
      '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    );
  }

  lines.push("");
  lines.push("<!-- Open Graph -->");
  lines.push(`<meta property="og:type" content="${escapeHtml(ogType)}" />`);
  lines.push(`<meta property="og:site_name" content="${escapeHtml(s.siteName)}" />`);
  lines.push(
    `<meta property="og:title" content="${escapeHtml(s.ogTitle ?? suggestedTitle)}" />`,
  );
  lines.push(
    `<meta property="og:description" content="${escapeHtml(s.ogDescription ?? suggestedDesc)}" />`,
  );
  lines.push(`<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`);
  lines.push(
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />${s.ogImage ? "" : " <!-- Replace with 1200x630 image -->"}`,
  );

  lines.push("");
  lines.push("<!-- Twitter / X Card -->");
  lines.push(
    `<meta name="twitter:card" content="${escapeHtml(s.twitterCard ?? "summary_large_image")}" />`,
  );
  lines.push(
    `<meta name="twitter:title" content="${escapeHtml(s.ogTitle ?? suggestedTitle)}" />`,
  );
  lines.push(
    `<meta name="twitter:description" content="${escapeHtml(s.ogDescription ?? suggestedDesc)}" />`,
  );
  lines.push(`<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`);

  lines.push("");
  lines.push("<!-- 2027 AI Discovery Link -->");
  lines.push(
    `<link rel="alternate" type="text/plain" title="LLMs.txt" href="${escapeHtml(`${s.origin}/llms.txt`)}" />`,
  );

  lines.push("");
  lines.push(...buildHreflangPatchLines(s));

  return {
    id: "meta-head",
    title: "HTML <head> SEO & Bilingual hreflang Patch",
    filename: "head-seo-patch.html",
    language: "html",
    summary:
      gaps.length > 0
        ? `Patches missing/weak ${gaps.join(", ")} with Open Graph, Twitter Card, /llms.txt discovery link, and bilingual hreflang tags.`
        : "Consolidated clean <head> SEO metadata, social preview cards, /llms.txt discovery link, and bilingual hreflang tags.",
    whyItMatters:
      "Clean title, description, canonical, social cards, and bilingual hreflang tags prevent cross-locale duplicate indexing and control how SERP and AI previews cite your page.",
    code: `${lines.join("\n")}\n`,
  };
}

/**
 * Generates the tailored 4-artifact 2027 Fix Kit (`llms.txt`, 2-preset `robots.txt`,
 * linked JSON-LD `@graph`, and `<head>` Meta + `hreflang` patch).
 */
export function buildFixKit(
  ctx: AuditContext,
  intelligence?: AuditIntelligence,
): FixKit {
  const signals = extractSignals(ctx, intelligence);
  return {
    version: "fix-kit-v1",
    generatedFor: signals.finalUrl,
    host: signals.host,
    detectedPurpose: signals.purpose,
    artifacts: {
      llmsTxt: buildLlmsTxtArtifact(signals),
      robotsTxt: buildRobotsTxtArtifact(signals),
      jsonLd: buildJsonLdArtifact(signals),
      metaHead: buildMetaHeadArtifact(signals),
    },
  };
}
