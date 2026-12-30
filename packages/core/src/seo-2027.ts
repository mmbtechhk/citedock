import { parse } from "node-html-parser";
import { isExplicitlyHidden } from "./html.js";
import { collapseWhitespace, textUnits, utf8ByteLength } from "./text.js";
import type { SecurityHeadersRaw } from "./types.js";

export interface HreflangEntry {
  lang: string;
  href: string;
  resolvedUrl: string | null;
  validBcp47: boolean;
  isSelf: boolean;
}

export interface HreflangAudit {
  htmlLang: string | null;
  hasHreflang: boolean;
  entries: HreflangEntry[];
  hasXDefault: boolean;
  hasSelfReference: boolean;
  invalidTags: string[];
  duplicateTags: string[];
  bilingualCoverage: {
    hasEn: boolean;
    hasZhHk: boolean;
    hasZhTw: boolean;
    hasZhHant: boolean;
    hasZhHans: boolean;
    hasJa: boolean;
    hasKo: boolean;
    isBilingualEnCjk: boolean;
  };
  status: "complete" | "partial" | "issues" | "missing";
  issues: string[];
}

export type SameAsPlatform =
  | "wikidata"
  | "wikipedia"
  | "linkedin"
  | "github"
  | "x"
  | "youtube"
  | "crunchbase"
  | "other";

export interface EntityGraphAudit {
  blockCount: number;
  validBlockCount: number;
  invalidBlockCount: number;
  schemaTypes: string[];
  hasGraph: boolean;
  nodeCount: number;
  idCount: number;
  hasIdCrossLinking: boolean;
  sameAsLinks: string[];
  authoritativeSameAs: { url: string; platform: SameAsPlatform }[];
  hasAuthoritativeSameAs: boolean;
  author: {
    present: boolean;
    names: string[];
    hasUrl: boolean;
    source: "jsonld" | "meta" | "both" | "none";
  };
  publisher: {
    present: boolean;
    names: string[];
    hasLogo: boolean;
  };
  freshness: {
    datePublished: string | null;
    dateModified: string | null;
    ageDays: number | null;
    status: "fresh" | "aging" | "stale" | "missing";
  };
  eeatScore: number;
}

export interface CwvTechReadinessAudit {
  renderBlockingHeadScripts: number;
  renderBlockingScriptSrcs: string[];
  imagesTotal: number;
  imagesMissingDimensions: number;
  imagesMissingAlt: number;
  imagesLazyCount: number;
  preloadCount: number;
  preloadAs: string[];
  hasFontPreload: boolean;
  hasHeroImagePreload: boolean;
  hasViewportMeta: boolean;
  viewportContent: string | null;
  isHttps: boolean;
  securityHeaders: {
    hsts: boolean;
    csp: boolean;
    xContentTypeOptions: boolean;
    xFrameOptions: boolean;
    presentCount: number;
    totalChecked: number;
    raw: SecurityHeadersRaw;
  };
  redirectCount: number;
  htmlBytes: number;
  htmlKb: number;
  readinessScore: number;
}

export type SerpFieldStatus = "optimal" | "too_short" | "too_long" | "missing";

export interface SerpSocialPreview {
  serp: {
    title: string | null;
    titleLength: number;
    titleDisplayWidth: number;
    titleStatus: SerpFieldStatus;
    description: string | null;
    descriptionLength: number;
    descriptionDisplayWidth: number;
    descriptionStatus: SerpFieldStatus;
    canonical: string | null;
    displayUrl: string;
  };
  openGraph: {
    title: string | null;
    description: string | null;
    image: string | null;
    type: string | null;
    url: string | null;
    siteName: string | null;
    complete: boolean;
    missingFields: string[];
  };
  twitterCard: {
    card: string | null;
    title: string | null;
    description: string | null;
    image: string | null;
    complete: boolean;
    missingFields: string[];
  };
}

export interface CitationFaqItem {
  question: string;
  answer: string;
}

export interface CitationReadySignals {
  directAnswerLeads: number;
  sampleDirectAnswers: string[];
  numericFactsCount: number;
  comparisonTableCount: number;
  listCount: number;
  listItemCount: number;
  faqPatternCount: number;
  faqItems: CitationFaqItem[];
  citabilitySignalScore: number;
}

export interface Seo2027Report {
  hreflang: HreflangAudit;
  entityGraph: EntityGraphAudit;
  cwvReadiness: CwvTechReadinessAudit;
  serpSocial: SerpSocialPreview;
  citationSignals: CitationReadySignals;
}

export interface Seo2027Input {
  html: string;
  finalUrl: string;
  securityHeaders?: SecurityHeadersRaw | null;
  redirectCount?: number;
  now?: Date;
}

const REGION_MISTAKEN_AS_LANGUAGE = new Set([
  "hk",
  "tw",
  "cn",
  "jp",
  "uk",
  "us",
  "sg",
]);

const BCP47_PATTERN =
  /^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?(?:-(?:[a-z0-9]{5,8}|\d[a-z0-9]{3}))*$/i;

export function isValidBcp47(tag: string): boolean {
  const trimmed = tag.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase() === "x-default") return true;
  if (trimmed.includes("_")) return false;
  if (!BCP47_PATTERN.test(trimmed)) return false;
  const primary = trimmed.split("-")[0].toLowerCase();
  if (REGION_MISTAKEN_AS_LANGUAGE.has(primary)) return false;
  return true;
}

function normalizeComparableUrl(raw: string, base: URL): string | null {
  try {
    const resolved = new URL(raw, base);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    resolved.hash = "";
    const pathname =
      resolved.pathname.length > 1 && resolved.pathname.endsWith("/")
        ? resolved.pathname.slice(0, -1)
        : resolved.pathname;
    return `${resolved.protocol}//${resolved.host.toLowerCase()}${pathname}${resolved.search}`;
  } catch {
    return null;
  }
}

export function auditHreflang(html: string, finalUrl: string): HreflangAudit {
  const root = parse(html);
  const base = new URL(finalUrl);
  const htmlLang = root.querySelector("html")?.getAttribute("lang")?.trim() || null;

  const canonicalHref =
    root
      .querySelectorAll("link")
      .find((node) =>
        (node.getAttribute("rel") ?? "")
          .toLowerCase()
          .split(/\s+/)
          .includes("canonical"),
      )
      ?.getAttribute("href")
      ?.trim() ?? null;

  const selfTargets = new Set<string>();
  const normalizedFinal = normalizeComparableUrl(finalUrl, base);
  if (normalizedFinal) selfTargets.add(normalizedFinal);
  if (canonicalHref) {
    const normalizedCanonical = normalizeComparableUrl(canonicalHref, base);
    if (normalizedCanonical) selfTargets.add(normalizedCanonical);
  }

  const entries: HreflangEntry[] = [];
  const seenLangs = new Map<string, number>();

  for (const link of root.querySelectorAll("link")) {
    const rels = (link.getAttribute("rel") ?? "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (!rels.includes("alternate")) continue;
    const rawLang = link.getAttribute("hreflang");
    if (rawLang === null || rawLang === undefined) continue;
    const lang = rawLang.trim();
    const href = (link.getAttribute("href") ?? "").trim();
    const resolvedUrl = href ? normalizeComparableUrl(href, base) : null;
    const validBcp47 = isValidBcp47(lang);
    const isSelf = resolvedUrl !== null && selfTargets.has(resolvedUrl);

    entries.push({ lang, href, resolvedUrl, validBcp47, isSelf });
    const lower = lang.toLowerCase();
    seenLangs.set(lower, (seenLangs.get(lower) ?? 0) + 1);
  }

  const hasHreflang = entries.length > 0;
  const hasXDefault = entries.some((entry) => entry.lang.toLowerCase() === "x-default");
  const hasSelfReference = entries.some((entry) => entry.isSelf);
  const invalidTags = [
    ...new Set(entries.filter((e) => !e.validBcp47).map((e) => e.lang)),
  ];
  const duplicateTags = [...seenLangs.entries()]
    .filter(([, count]) => count > 1)
    .map(([lang]) => lang);

  const lowerLangs = entries
    .filter((e) => e.validBcp47)
    .map((e) => e.lang.toLowerCase());
  const hasZhHk = lowerLangs.some((l) => l === "zh-hk" || l === "zh-hant-hk");
  const hasZhTw = lowerLangs.some((l) => l === "zh-tw" || l === "zh-hant-tw");
  const hasZhHant =
    hasZhHk || hasZhTw || lowerLangs.some((l) => l === "zh-hant");
  const hasZhHans = lowerLangs.some(
    (l) => l === "zh-cn" || l === "zh-sg" || l === "zh-hans" || l === "zh-hans-cn",
  );
  const hasJa = lowerLangs.some((l) => l === "ja" || l.startsWith("ja-"));
  const hasKo = lowerLangs.some((l) => l === "ko" || l.startsWith("ko-"));
  const hasEn = lowerLangs.some((l) => l === "en" || l.startsWith("en-"));
  const hasAnyCjk = hasZhHant || hasZhHans || hasJa || hasKo || lowerLangs.includes("zh");
  const isBilingualEnCjk = hasEn && hasAnyCjk;

  const issues: string[] = [];
  if (!hasHreflang) {
    issues.push('No <link rel="alternate" hreflang> declarations found.');
  } else {
    if (invalidTags.length > 0) {
      issues.push(`Invalid BCP-47 hreflang tag(s): ${invalidTags.join(", ")}.`);
    }
    if (duplicateTags.length > 0) {
      issues.push(`Duplicate hreflang tag(s): ${duplicateTags.join(", ")}.`);
    }
    if (!hasSelfReference) {
      issues.push("Missing self-referencing hreflang link for the current URL.");
    }
    if (!hasXDefault) {
      issues.push('Missing hreflang="x-default" fallback entry.');
    }
  }

  let status: HreflangAudit["status"];
  if (!hasHreflang) status = "missing";
  else if (invalidTags.length > 0 || duplicateTags.length > 0) status = "issues";
  else if (hasSelfReference && hasXDefault) status = "complete";
  else status = "partial";

  return {
    htmlLang,
    hasHreflang,
    entries,
    hasXDefault,
    hasSelfReference,
    invalidTags,
    duplicateTags,
    bilingualCoverage: {
      hasEn,
      hasZhHk,
      hasZhTw,
      hasZhHant,
      hasZhHans,
      hasJa,
      hasKo,
      isBilingualEnCjk,
    },
    status,
    issues,
  };
}

function classifySameAsPlatform(url: string): SameAsPlatform {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    if (host === "wikidata.org" || host.endsWith(".wikidata.org")) return "wikidata";
    if (host === "wikipedia.org" || host.endsWith(".wikipedia.org")) return "wikipedia";
    if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return "linkedin";
    if (host === "github.com" || host.endsWith(".github.com")) return "github";
    if (host === "x.com" || host === "twitter.com") return "x";
    if (host === "youtube.com" || host === "youtu.be") return "youtube";
    if (host === "crunchbase.com" || host.endsWith(".crunchbase.com")) return "crunchbase";
    return "other";
  } catch {
    return "other";
  }
}

function parseIsoDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return null;
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return null;
  const year = new Date(ms).getUTCFullYear();
  if (year < 1990 || year > 2100) return null;
  return trimmed;
}

function extractNamesFromEntity(
  value: unknown,
  idNameMap: Map<string, string>,
): { names: string[]; hasUrl: boolean; hasLogo: boolean } {
  const names: string[] = [];
  let hasUrl = false;
  let hasLogo = false;

  const handle = (item: unknown) => {
    if (typeof item === "string" && item.trim()) {
      names.push(item.trim());
      return;
    }
    if (Array.isArray(item)) {
      item.forEach(handle);
      return;
    }
    if (typeof item !== "object" || item === null) return;
    const rec = item as Record<string, unknown>;
    if (typeof rec.name === "string" && rec.name.trim()) {
      names.push(rec.name.trim());
    } else if (typeof rec["@id"] === "string") {
      const resolved = idNameMap.get(rec["@id"]);
      if (resolved) names.push(resolved);
    }
    if (typeof rec.url === "string" && /^https?:\/\//i.test(rec.url)) {
      hasUrl = true;
    }
    if (rec.logo !== undefined && rec.logo !== null && rec.logo !== "") {
      hasLogo = true;
    }
  };

  handle(value);
  return { names: [...new Set(names)], hasUrl, hasLogo };
}

export function auditEntityGraph(
  html: string,
  now: Date = new Date(),
): EntityGraphAudit {
  const root = parse(html);
  const scripts = root.querySelectorAll('script[type="application/ld+json"]');
  const blockCount = scripts.length;

  let validBlockCount = 0;
  let invalidBlockCount = 0;
  let hasGraph = false;

  const nodes: Record<string, unknown>[] = [];
  const schemaTypes = new Set<string>();
  const declaredIds = new Set<string>();
  const referencedIds = new Set<string>();
  const idNameMap = new Map<string, string>();
  const sameAsSet = new Set<string>();

  const collectFromObject = (
    obj: Record<string, unknown>,
    isRootNode: boolean,
  ) => {
    const keys = Object.keys(obj);
    const idVal = typeof obj["@id"] === "string" ? obj["@id"].trim() : null;
    const typeVal = obj["@type"];

    if (!isRootNode && idVal && keys.length === 1 && keys[0] === "@id") {
      referencedIds.add(idVal);
      return;
    }

    if (typeVal !== undefined) {
      nodes.push(obj);
      if (typeof typeVal === "string" && typeVal.trim()) {
        schemaTypes.add(typeVal.trim());
      } else if (Array.isArray(typeVal)) {
        for (const t of typeVal) {
          if (typeof t === "string" && t.trim()) schemaTypes.add(t.trim());
        }
      }
      if (idVal) {
        declaredIds.add(idVal);
        if (typeof obj.name === "string" && obj.name.trim()) {
          idNameMap.set(idVal, obj.name.trim());
        }
      }
    } else if (idVal && keys.length > 1) {
      declaredIds.add(idVal);
    }

    if (obj.sameAs !== undefined) {
      const list = Array.isArray(obj.sameAs) ? obj.sameAs : [obj.sameAs];
      for (const entry of list) {
        if (typeof entry === "string" && /^https?:\/\//i.test(entry.trim())) {
          sameAsSet.add(entry.trim());
        }
      }
    }

    for (const [key, val] of Object.entries(obj)) {
      if (key === "@context" || key === "@type" || key === "@id") continue;
      if (key === "@graph") {
        hasGraph = true;
        visit(val, true);
      } else {
        visit(val, false);
      }
    }
  };

  const visit = (value: unknown, isRootNode: boolean) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, isRootNode);
      return;
    }
    if (typeof value === "object" && value !== null) {
      collectFromObject(value as Record<string, unknown>, isRootNode);
    }
  };

  for (const script of scripts) {
    try {
      const parsed: unknown = JSON.parse(script.text);
      validBlockCount += 1;
      visit(parsed, true);
    } catch {
      invalidBlockCount += 1;
    }
  }

  const authorNames = new Set<string>();
  let authorHasUrl = false;
  let hasJsonLdAuthor = false;

  const publisherNames = new Set<string>();
  let publisherHasLogo = false;

  let datePublished: string | null = null;
  let dateModified: string | null = null;

  for (const node of nodes) {
    if (node.author !== undefined) {
      const extracted = extractNamesFromEntity(node.author, idNameMap);
      if (extracted.names.length > 0) {
        hasJsonLdAuthor = true;
        extracted.names.forEach((n) => authorNames.add(n));
      }
      if (extracted.hasUrl) authorHasUrl = true;
    }
    if (node.publisher !== undefined) {
      const extracted = extractNamesFromEntity(node.publisher, idNameMap);
      extracted.names.forEach((n) => publisherNames.add(n));
      if (extracted.hasLogo) publisherHasLogo = true;
    }
    const typeList = Array.isArray(node["@type"])
      ? node["@type"]
      : [node["@type"]];
    if (
      typeList.some(
        (t) =>
          typeof t === "string" &&
          /^(?:Organization|Corporation|LocalBusiness|NewsMediaOrganization)$/i.test(
            t,
          ),
      )
    ) {
      if (typeof node.name === "string" && node.name.trim()) {
        publisherNames.add(node.name.trim());
      }
      if (node.logo !== undefined && node.logo !== null && node.logo !== "") {
        publisherHasLogo = true;
      }
    }

    if (!datePublished) datePublished = parseIsoDate(node.datePublished);
    if (!dateModified) dateModified = parseIsoDate(node.dateModified);
  }

  const metaAuthor =
    root.querySelector('meta[name="author"]')?.getAttribute("content")?.trim() ||
    null;
  if (metaAuthor) authorNames.add(metaAuthor);

  const metaPublished = parseIsoDate(
    root
      .querySelector('meta[property="article:published_time"]')
      ?.getAttribute("content") ??
      root.querySelector('meta[name="publish-date"]')?.getAttribute("content") ??
      root.querySelector("time[datetime]")?.getAttribute("datetime"),
  );
  const metaModified = parseIsoDate(
    root
      .querySelector('meta[property="article:modified_time"]')
      ?.getAttribute("content") ??
      root.querySelector('meta[name="last-modified"]')?.getAttribute("content"),
  );

  if (!datePublished && metaPublished) datePublished = metaPublished;
  if (!dateModified && metaModified) dateModified = metaModified;

  const newestDateStr = dateModified ?? datePublished;
  let ageDays: number | null = null;
  let freshnessStatus: EntityGraphAudit["freshness"]["status"] = "missing";
  if (newestDateStr) {
    const ms = Date.parse(newestDateStr);
    if (!Number.isNaN(ms)) {
      ageDays = Math.max(0, Math.floor((now.getTime() - ms) / 86_400_000));
      freshnessStatus =
        ageDays <= 180 ? "fresh" : ageDays <= 365 ? "aging" : "stale";
    }
  }

  const sameAsLinks = [...sameAsSet];
  const authoritativeSameAs = sameAsLinks
    .map((url) => ({ url, platform: classifySameAsPlatform(url) }))
    .filter((entry) => entry.platform !== "other");
  const hasAuthoritativeSameAs = authoritativeSameAs.length > 0;

  const hasIdCrossLinking =
    declaredIds.size > 0 &&
    [...referencedIds].some((ref) => declaredIds.has(ref));

  const authorSource: EntityGraphAudit["author"]["source"] =
    hasJsonLdAuthor && metaAuthor
      ? "both"
      : hasJsonLdAuthor
        ? "jsonld"
        : metaAuthor
          ? "meta"
          : "none";

  let eeatScore = 0;
  if (validBlockCount > 0 && schemaTypes.size > 0) eeatScore += 20;
  if (hasIdCrossLinking) eeatScore += 20;
  else if (declaredIds.size > 0) eeatScore += 10;
  if (hasAuthoritativeSameAs) eeatScore += 20;
  else if (sameAsLinks.length > 0) eeatScore += 10;
  if (authorNames.size > 0) eeatScore += 15;
  if (publisherNames.size > 0) eeatScore += 10;
  if (freshnessStatus === "fresh") eeatScore += 15;
  else if (freshnessStatus === "aging") eeatScore += 10;
  else if (freshnessStatus === "stale") eeatScore += 5;

  return {
    blockCount,
    validBlockCount,
    invalidBlockCount,
    schemaTypes: [...schemaTypes],
    hasGraph,
    nodeCount: nodes.length,
    idCount: declaredIds.size,
    hasIdCrossLinking,
    sameAsLinks,
    authoritativeSameAs,
    hasAuthoritativeSameAs,
    author: {
      present: authorNames.size > 0,
      names: [...authorNames],
      hasUrl: authorHasUrl,
      source: authorSource,
    },
    publisher: {
      present: publisherNames.size > 0,
      names: [...publisherNames],
      hasLogo: publisherHasLogo,
    },
    freshness: {
      datePublished,
      dateModified,
      ageDays,
      status: freshnessStatus,
    },
    eeatScore: Math.min(100, eeatScore),
  };
}

const NON_BLOCKING_SCRIPT_TYPES = new Set([
  "module",
  "application/ld+json",
  "application/json",
  "importmap",
  "speculationrules",
  "text/template",
]);

export function auditCwvReadiness(input: {
  html: string;
  finalUrl: string;
  securityHeaders?: SecurityHeadersRaw | null;
  redirectCount?: number;
}): CwvTechReadinessAudit {
  const root = parse(input.html);
  const head = root.querySelector("head");
  const headScripts = head ? head.querySelectorAll("script[src]") : [];

  const renderBlockingScriptSrcs: string[] = [];
  for (const script of headScripts) {
    const src = (script.getAttribute("src") ?? "").trim();
    if (!src) continue;
    const type = (script.getAttribute("type") ?? "").trim().toLowerCase();
    if (
      script.hasAttribute("defer") ||
      script.hasAttribute("async") ||
      NON_BLOCKING_SCRIPT_TYPES.has(type)
    ) {
      continue;
    }
    renderBlockingScriptSrcs.push(src);
  }

  const images = root.querySelectorAll("img");
  let imagesMissingDimensions = 0;
  let imagesMissingAlt = 0;
  let imagesLazyCount = 0;

  for (const img of images) {
    const width = (img.getAttribute("width") ?? "").trim();
    const height = (img.getAttribute("height") ?? "").trim();
    if (!width || !height) imagesMissingDimensions += 1;
    if (!img.hasAttribute("alt")) imagesMissingAlt += 1;
    if ((img.getAttribute("loading") ?? "").toLowerCase() === "lazy") {
      imagesLazyCount += 1;
    }
  }

  const preloadLinks = root.querySelectorAll("link").filter((link) =>
    (link.getAttribute("rel") ?? "")
      .toLowerCase()
      .split(/\s+/)
      .includes("preload"),
  );
  const preloadAs = [
    ...new Set(
      preloadLinks
        .map((link) => (link.getAttribute("as") ?? "").trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const hasFontPreload = preloadAs.includes("font");
  const hasHeroImagePreload = preloadAs.includes("image");

  const viewportContent =
    root
      .querySelectorAll("meta")
      .find(
        (m) => (m.getAttribute("name") ?? "").trim().toLowerCase() === "viewport",
      )
      ?.getAttribute("content")
      ?.trim() || null;
  const hasViewportMeta =
    viewportContent !== null && /width\s*=\s*device-width/i.test(viewportContent);

  let isHttps = false;
  try {
    isHttps = new URL(input.finalUrl).protocol === "https:";
  } catch {
    isHttps = false;
  }

  const raw: SecurityHeadersRaw = {
    strictTransportSecurity:
      input.securityHeaders?.strictTransportSecurity ?? null,
    contentSecurityPolicy: input.securityHeaders?.contentSecurityPolicy ?? null,
    xContentTypeOptions: input.securityHeaders?.xContentTypeOptions ?? null,
    xFrameOptions: input.securityHeaders?.xFrameOptions ?? null,
  };

  const hsts = Boolean(raw.strictTransportSecurity);
  const csp = Boolean(raw.contentSecurityPolicy);
  const xContentTypeOptions = Boolean(raw.xContentTypeOptions);
  const xFrameOptions =
    Boolean(raw.xFrameOptions) ||
    Boolean(
      raw.contentSecurityPolicy &&
        /\bframe-ancestors\b/i.test(raw.contentSecurityPolicy),
    );
  const presentCount =
    Number(hsts) +
    Number(csp) +
    Number(xContentTypeOptions) +
    Number(xFrameOptions);

  const redirectCount = Math.max(0, input.redirectCount ?? 0);
  const htmlBytes = utf8ByteLength(input.html);
  const htmlKb = Math.round((htmlBytes / 1024) * 10) / 10;

  let readinessScore = 0;
  if (renderBlockingScriptSrcs.length === 0) readinessScore += 25;
  else if (renderBlockingScriptSrcs.length === 1) readinessScore += 12;

  if (images.length === 0) readinessScore += 20;
  else {
    const sizedRatio =
      (images.length - imagesMissingDimensions) / images.length;
    readinessScore += Math.round(sizedRatio * 20);
  }

  if (hasViewportMeta) readinessScore += 15;
  if (isHttps) readinessScore += 15;
  readinessScore += presentCount * 3;
  if (redirectCount === 0) readinessScore += 8;
  else if (redirectCount === 1) readinessScore += 5;
  if (preloadLinks.length > 0 || htmlBytes <= 250 * 1024) readinessScore += 5;

  return {
    renderBlockingHeadScripts: renderBlockingScriptSrcs.length,
    renderBlockingScriptSrcs: renderBlockingScriptSrcs.slice(0, 5),
    imagesTotal: images.length,
    imagesMissingDimensions,
    imagesMissingAlt,
    imagesLazyCount,
    preloadCount: preloadLinks.length,
    preloadAs,
    hasFontPreload,
    hasHeroImagePreload,
    hasViewportMeta,
    viewportContent,
    isHttps,
    securityHeaders: {
      hsts,
      csp,
      xContentTypeOptions,
      xFrameOptions,
      presentCount,
      totalChecked: 4,
      raw,
    },
    redirectCount,
    htmlBytes,
    htmlKb,
    readinessScore: Math.min(100, readinessScore),
  };
}

const WIDE_CHAR_PATTERN =
  /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/;

/** CJK/fullwidth characters occupy ~2 Latin columns in Google SERP pixel width. */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += WIDE_CHAR_PATTERN.test(ch) ? 2 : 1;
  }
  return width;
}

function serpRangeStatus(
  text: string | null,
  minWidth: number,
  maxWidth: number,
): SerpFieldStatus {
  if (!text) return "missing";
  const w = displayWidth(text);
  if (w < minWidth) return "too_short";
  if (w > maxWidth) return "too_long";
  return "optimal";
}

function formatDisplayUrl(finalUrl: string): string {
  try {
    const parsed = new URL(finalUrl);
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length === 0) return parsed.hostname;
    return `${parsed.hostname} › ${segments.slice(0, 3).join(" › ")}`;
  } catch {
    return finalUrl;
  }
}

function getMetaContent(
  root: ReturnType<typeof parse>,
  attrName: "name" | "property",
  key: string,
): string | null {
  const target = key.toLowerCase();
  const node = root
    .querySelectorAll("meta")
    .find(
      (m) => (m.getAttribute(attrName) ?? "").trim().toLowerCase() === target,
    );
  const content = node?.getAttribute("content")?.trim();
  return content ? content : null;
}

export function extractSerpSocialPreview(
  html: string,
  finalUrl: string,
): SerpSocialPreview {
  const root = parse(html);
  const title =
    root.querySelector("title")?.text.replace(/\s+/g, " ").trim() || null;
  const description = getMetaContent(root, "name", "description");
  const canonical =
    root
      .querySelectorAll("link")
      .find((link) =>
        (link.getAttribute("rel") ?? "")
          .toLowerCase()
          .split(/\s+/)
          .includes("canonical"),
      )
      ?.getAttribute("href")
      ?.trim() || null;

  const ogTitle = getMetaContent(root, "property", "og:title");
  const ogDescription = getMetaContent(root, "property", "og:description");
  const ogImage = getMetaContent(root, "property", "og:image");
  const ogType = getMetaContent(root, "property", "og:type");
  const ogUrl = getMetaContent(root, "property", "og:url");
  const ogSiteName = getMetaContent(root, "property", "og:site_name");

  const ogMissing: string[] = [];
  if (!ogTitle) ogMissing.push("og:title");
  if (!ogDescription) ogMissing.push("og:description");
  if (!ogImage) ogMissing.push("og:image");
  if (!ogType) ogMissing.push("og:type");
  if (!ogUrl) ogMissing.push("og:url");

  const twCard =
    getMetaContent(root, "name", "twitter:card") ??
    getMetaContent(root, "property", "twitter:card");
  const twTitle =
    getMetaContent(root, "name", "twitter:title") ??
    getMetaContent(root, "property", "twitter:title");
  const twDescription =
    getMetaContent(root, "name", "twitter:description") ??
    getMetaContent(root, "property", "twitter:description");
  const twImage =
    getMetaContent(root, "name", "twitter:image") ??
    getMetaContent(root, "property", "twitter:image");

  const twMissing: string[] = [];
  if (!twCard) twMissing.push("twitter:card");
  if (!twTitle && !ogTitle) twMissing.push("twitter:title");
  if (!twDescription && !ogDescription) twMissing.push("twitter:description");
  if (!twImage && !ogImage) twMissing.push("twitter:image");

  return {
    serp: {
      title,
      titleLength: title ? title.length : 0,
      titleDisplayWidth: title ? displayWidth(title) : 0,
      titleStatus: serpRangeStatus(title, 30, 60),
      description,
      descriptionLength: description ? description.length : 0,
      descriptionDisplayWidth: description ? displayWidth(description) : 0,
      descriptionStatus: serpRangeStatus(description, 70, 160),
      canonical,
      displayUrl: formatDisplayUrl(finalUrl),
    },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      image: ogImage,
      type: ogType,
      url: ogUrl,
      siteName: ogSiteName,
      complete: ogMissing.length === 0,
      missingFields: ogMissing,
    },
    twitterCard: {
      card: twCard,
      title: twTitle,
      description: twDescription,
      image: twImage,
      complete: twMissing.length === 0,
      missingFields: twMissing,
    },
  };
}

const VAGUE_OPENER_RE =
  /^(?:this|these|that|those|it|they|here|above|這個|這些|那個|上述|它|它們|這裡)(?:\s|[，,]|的)/i;

const DIRECT_ANSWER_CUE_RE =
  /\b(?:is|are|provides?|offers?|enables?|helps?|tracks?|monitors?|measures?|supports?|means?|refers? to|combines?|delivers?|evaluates?|analyzes?|audits?|generates?|detects?)\b|是|為|提供|協助|支援|監測|追蹤|包含|透過|適合|讓/;

const QUESTION_HEADING_RE =
  /[?？]$|^(?:what|how|why|when|where|who|can|does|do|is|are|should|will)\b|^(?:如何|什麼|甚麼|點解|邊個|為何|幾時|是否|點樣|幾耐|要多久)/i;

const NUMERIC_FACT_RE =
  /(?:[$€£¥]|HKD|TWD|USD|EUR|GBP|港幣|新台幣)\s*\d[\d,.]*|\b\d[\d,.]*\s*(?:%|x\b|ms\b|s\b|kb\b|mb\b|gb\b|tb\b|seconds?|minutes?|hours?|days?|weeks?|months?|years?|users?|customers?|companies|pages?|engines?|bots?)\b|\d[\d,.]*\s*(?:%|倍|年|個月|月|日|天|秒|分鐘|小時|週|元|人|間|個|頁|項|款)/gi;

function extractJsonLdFaqItems(root: ReturnType<typeof parse>): CitationFaqItem[] {
  const items: CitationFaqItem[] = [];
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed: unknown = JSON.parse(script.text);
      const visit = (val: unknown) => {
        if (Array.isArray(val)) {
          val.forEach(visit);
          return;
        }
        if (typeof val !== "object" || val === null) return;
        const rec = val as Record<string, unknown>;
        const types = Array.isArray(rec["@type"]) ? rec["@type"] : [rec["@type"]];
        if (types.includes("Question") && typeof rec.name === "string") {
          const accepted = rec.acceptedAnswer as Record<string, unknown> | undefined;
          const ansText =
            typeof accepted?.text === "string"
              ? collapseWhitespace(accepted.text)
              : "";
          const qText = collapseWhitespace(rec.name);
          if (qText && ansText) {
            items.push({ question: qText, answer: ansText.slice(0, 280) });
          }
        }
        if (rec["@graph"]) visit(rec["@graph"]);
        if (rec.mainEntity) visit(rec.mainEntity);
      };
      visit(parsed);
    } catch {
      // Ignore malformed JSON-LD
    }
  }
  return items;
}

export function extractCitationSignals(html: string): CitationReadySignals {
  const rawRoot = parse(html);
  const jsonLdFaqs = extractJsonLdFaqItems(rawRoot);

  for (const node of rawRoot.querySelectorAll("script, style, noscript, template")) {
    node.remove();
  }
  const source =
    rawRoot.querySelector("main") ?? rawRoot.querySelector("body") ?? rawRoot;
  const content = parse(source.innerHTML);
  for (const node of content.querySelectorAll("nav, footer")) node.remove();
  for (const node of content.querySelectorAll("[hidden], [aria-hidden], [style]")) {
    if (isExplicitlyHidden(node)) node.remove();
  }

  const directAnswers: string[] = [];
  const seenAnswers = new Set<string>();
  for (const p of content.querySelectorAll("p, dd")) {
    const full = collapseWhitespace(p.text);
    if (!full) continue;
    const firstSentence =
      full.split(/(?<=[。！？])|(?<!\d)(?<=[.!?])(?=\s|$)/)[0]?.trim() ?? full;
    const units = textUnits(firstSentence).norm;
    if (units < 8 || units > 65) continue;
    if (VAGUE_OPENER_RE.test(firstSentence)) continue;
    if (!DIRECT_ANSWER_CUE_RE.test(firstSentence)) continue;
    const key = firstSentence.toLowerCase();
    if (seenAnswers.has(key)) continue;
    seenAnswers.add(key);
    directAnswers.push(firstSentence.slice(0, 180));
  }

  const bodyText = collapseWhitespace(content.structuredText);
  const numericFactsCount = (bodyText.match(NUMERIC_FACT_RE) ?? []).length;

  let comparisonTableCount = 0;
  for (const table of content.querySelectorAll("table")) {
    const rows = table.querySelectorAll("tr");
    if (rows.length < 2) continue;
    if (rows.some((row) => row.querySelectorAll("th, td").length >= 2)) {
      comparisonTableCount += 1;
    }
  }

  const listCount = content.querySelectorAll("ul, ol").length;
  const listItemCount = content.querySelectorAll("li").length;

  const faqMap = new Map<string, CitationFaqItem>();
  const addFaq = (question: string, answer: string) => {
    const q = collapseWhitespace(question);
    const a = collapseWhitespace(answer);
    if (!q || q.length < 4 || !a || a.length < 8) return;
    const key = q.toLowerCase();
    if (!faqMap.has(key)) {
      faqMap.set(key, { question: q.slice(0, 180), answer: a.slice(0, 280) });
    }
  };

  for (const details of content.querySelectorAll("details")) {
    const summary = details.querySelector("summary");
    if (!summary) continue;
    const q = collapseWhitespace(summary.text);
    const full = collapseWhitespace(details.text);
    const answer = full.startsWith(q) ? full.slice(q.length).trim() : full;
    addFaq(q, answer);
  }

  const children = content.querySelectorAll("h2, h3, h4, p");
  for (let i = 0; i < children.length; i += 1) {
    const node = children[i];
    const tag = node.rawTagName.toLowerCase();
    if (tag !== "h2" && tag !== "h3" && tag !== "h4") continue;
    const headingText = collapseWhitespace(node.text);
    if (!QUESTION_HEADING_RE.test(headingText)) continue;
    const next = children[i + 1];
    if (next && next.rawTagName.toLowerCase() === "p") {
      addFaq(headingText, next.text);
    }
  }

  for (const dl of content.querySelectorAll("dl")) {
    const dts = dl.querySelectorAll("dt");
    const dds = dl.querySelectorAll("dd");
    const pairs = Math.min(dts.length, dds.length);
    for (let i = 0; i < pairs; i += 1) {
      addFaq(dts[i].text, dds[i].text);
    }
  }

  for (const item of jsonLdFaqs) {
    addFaq(item.question, item.answer);
  }

  const faqItems = [...faqMap.values()];
  const faqPatternCount = faqItems.length;

  let score = 0;
  if (directAnswers.length >= 3) score += 25;
  else if (directAnswers.length >= 1) score += 15;
  if (numericFactsCount >= 5) score += 25;
  else if (numericFactsCount >= 2) score += 15;
  else if (numericFactsCount >= 1) score += 8;
  if (comparisonTableCount >= 1) score += 15;
  if (listCount >= 1 && listItemCount >= 3) score += 15;
  else if (listItemCount >= 1) score += 8;
  if (faqPatternCount >= 2) score += 20;
  else if (faqPatternCount === 1) score += 12;

  return {
    directAnswerLeads: directAnswers.length,
    sampleDirectAnswers: directAnswers.slice(0, 3),
    numericFactsCount,
    comparisonTableCount,
    listCount,
    listItemCount,
    faqPatternCount,
    faqItems: faqItems.slice(0, 8),
    citabilitySignalScore: Math.min(100, score),
  };
}

export function analyzeSeo2027(input: Seo2027Input): Seo2027Report {
  return {
    hreflang: auditHreflang(input.html, input.finalUrl),
    entityGraph: auditEntityGraph(input.html, input.now),
    cwvReadiness: auditCwvReadiness({
      html: input.html,
      finalUrl: input.finalUrl,
      securityHeaders: input.securityHeaders,
      redirectCount: input.redirectCount,
    }),
    serpSocial: extractSerpSocialPreview(input.html, input.finalUrl),
    citationSignals: extractCitationSignals(input.html),
  };
}
