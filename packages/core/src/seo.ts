import { parse } from "node-html-parser";
import {
  assessContent,
  contentCaps,
  genericLabel,
  hasConcreteDetail,
  overlapRatio,
  readinessCap,
} from "./content-quality.js";
import type { AuditContext } from "./context.js";
import { MIN_READABLE_UNITS } from "./geo.js";
import { purposeCap } from "./purpose.js";
import { crawlerBlocked } from "./robots.js";
import { auditHreflang, extractSerpSocialPreview } from "./seo-2027.js";
import { textUnits } from "./text.js";
import {
  gradeForScore,
  PURPOSE_LABELS,
  roundOne,
  type AuditGrade,
  type ScoreCap,
} from "./types.js";

export const SEO_RULES_VERSION = "seo-2027-v1" as const;

export type SeoStatus = "pass" | "warning" | "fail" | "not-applicable";
export type SeoCategoryId = "content" | "technical" | "relevance";

export interface SeoCheck {
  id: string;
  title: string;
  category: SeoCategoryId;
  status: SeoStatus;
  weight: number;
  score: number | null;
  earnedPoints: number;
  availablePoints: number;
  evidence: string[];
  recommendation: string | null;
}

export interface SeoCategoryScore {
  id: SeoCategoryId;
  title: string;
  weight: number;
  score: number;
  earned: number;
}

export interface SeoReport {
  version: typeof SEO_RULES_VERSION;
  score: number;
  rawScore: number;
  grade: AuditGrade;
  finalUrl: string;
  checks: SeoCheck[];
  categories: SeoCategoryScore[];
  caps: ScoreCap[];
  content: {
    textUnits: number;
    paragraphs: number;
    preview: string;
  };
}

const SEO_CATEGORIES: readonly {
  id: SeoCategoryId;
  title: string;
  weight: number;
}[] = [
  { id: "content", title: "Content Usability", weight: 45 },
  { id: "technical", title: "Technical Foundations", weight: 35 },
  { id: "relevance", title: "Topic & Metadata Alignment", weight: 20 },
];

/**
 * Deterministic 18-check technical & content SEO auditor (zero LLM calls).
 */
export function scoreSeo(ctx: AuditContext): SeoReport {
  const html = ctx.fetch.html ?? "";
  const root = parse(html);
  const finalUrl = new URL(ctx.fetch.finalUrl);
  const checks: SeoCheck[] = [];

  const add = (
    id: string,
    title: string,
    category: SeoCategoryId,
    weight: number,
    score: number | null,
    evidence: string[],
    recommendation: string,
  ) => {
    const status: SeoStatus =
      score === null
        ? "not-applicable"
        : score >= 90
          ? "pass"
          : score > 0
            ? "warning"
            : "fail";
    checks.push({
      id,
      title,
      category,
      status,
      weight,
      score: score === null ? null : roundOne(score),
      earnedPoints: 0,
      availablePoints: 0,
      evidence,
      recommendation:
        status === "pass" || status === "not-applicable"
          ? null
          : recommendation,
    });
  };

  const body =
    (ctx.page.contentBlocks.length
      ? ctx.page.contentBlocks
      : ctx.page.paragraphs
    ).join(" ") || ctx.page.text;
  const quality = assessContent(ctx.page, ctx.purpose);

  // 1. Indexability
  const indexDirectives = root
    .querySelectorAll("meta")
    .filter((node) =>
      ["robots", "googlebot"].includes(
        (node.getAttribute("name") ?? "").toLowerCase(),
      ),
    )
    .map((node) => node.getAttribute("content") ?? "");
  const header = ctx.fetch.xRobotsTag ?? "";
  const googleHeaders = header
    .split(/,(?=\s*[\w-]+\s*:)/)
    .filter(
      (part) => !/^\s*[\w-]+\s*:/.test(part) || /^\s*googlebot\s*:/i.test(part),
    );
  const noindex = [...indexDirectives, ...googleHeaders].some((value) =>
    /\b(?:noindex|none)\b/i.test(value),
  );
  const blocked = crawlerBlocked(
    ctx.fetch.robotsText,
    "Googlebot",
    finalUrl.pathname + finalUrl.search,
  );
  const robotsUnknown =
    ctx.fetch.robotsText === null &&
    ctx.fetch.robotsStatus !== 404 &&
    ctx.fetch.robotsStatus !== 410;
  const indexBlocked = !ctx.fetch.ok || noindex || blocked;

  add(
    "indexability",
    "Crawlability & Indexing Directives",
    "technical",
    12,
    indexBlocked ? 0 : robotsUnknown ? 40 : 100,
    [
      `HTTP ${ctx.fetch.status ?? "unreachable"}`,
      ...(indexDirectives.length
        ? indexDirectives.map((v) => `meta robots: ${v}`)
        : ["No noindex meta directive detected"]),
      ...(header ? [`X-Robots-Tag: ${header}`] : []),
      blocked
        ? "robots.txt disallows Googlebot on this path"
        : robotsUnknown
          ? "robots.txt could not be confirmed"
          : "Googlebot is allowed on this path",
    ],
    "Ensure public pages return HTTP 200 without accidental noindex directives or Googlebot blocks in robots.txt.",
  );

  // 2. Title
  const titles = root.querySelectorAll("title");
  const title = ctx.page.title;
  const titleOverlap = title ? overlapRatio(title, body) : 0;
  const titleScore = !title
    ? 0
    : (titles.length === 1 ? 25 : 0) +
      (!genericLabel(title) && textUnits(title).norm >= 3 ? 25 : 0) +
      (titleOverlap >= 0.6
        ? 50
        : titleOverlap >= 0.3
          ? 25
          : titleOverlap > 0
            ? 10
            : 0);
  add(
    "title",
    "Page Title & Topic Alignment",
    "relevance",
    8,
    titleScore,
    [
      title ? `title: ${title}` : "Missing non-empty <title>",
      `Found ${titles.length} <title> tag(s)`,
      `Title-to-body token overlap: ${Math.round(titleOverlap * 100)}%`,
    ],
    "Provide a single, descriptive <title> (30-60 display columns) that matches the main page topic.",
  );

  // 3. Meta description
  const descriptions = root
    .querySelectorAll("meta")
    .filter(
      (node) => (node.getAttribute("name") ?? "").toLowerCase() === "description",
    );
  const description = ctx.page.metaDescription;
  const descOverlap = description ? overlapRatio(description, body) : 0;
  const descScore = !description
    ? 0
    : (descriptions.length === 1 ? 20 : 0) +
      (textUnits(description).norm >= 12
        ? hasConcreteDetail(description)
          ? 30
          : 15
        : 0) +
      (descOverlap >= 0.6
        ? 50
        : descOverlap >= 0.3
          ? 25
          : descOverlap > 0
            ? 10
            : 0);
  add(
    "description",
    "Meta Description Specificity",
    "relevance",
    5,
    descScore,
    [
      description ?? "Missing meta description",
      `Description-to-body token overlap: ${Math.round(descOverlap * 100)}%`,
    ],
    "Write a unique, concrete meta description (70-160 display columns) summarizing this exact page.",
  );

  // 4. Canonical
  const canonicals = root
    .querySelectorAll("link")
    .filter((node) =>
      (node.getAttribute("rel") ?? "")
        .toLowerCase()
        .split(/\s+/)
        .includes("canonical"),
    );
  const canonicalHref = canonicals[0]?.getAttribute("href") ?? "";
  let canonical: URL | null = null;
  try {
    const target = new URL(canonicalHref, finalUrl);
    if (
      canonicalHref.trim() &&
      ["http:", "https:"].includes(target.protocol) &&
      !target.username &&
      !target.password
    ) {
      canonical = target;
    }
  } catch {
    // Invalid canonical URL
  }
  const sameHost =
    canonical?.hostname.replace(/^www\./, "") ===
    finalUrl.hostname.replace(/^www\./, "");
  const canonicalScore =
    canonicals.length !== 1 || !canonical
      ? 0
      : !sameHost
        ? 40
        : !/^https?:\/\//i.test(canonicalHref) ||
            canonical.pathname !== finalUrl.pathname ||
            canonical.search !== finalUrl.search
          ? 70
          : 100;
  add(
    "canonical",
    "Canonical Link Consistency",
    "technical",
    5,
    canonicalScore,
    [
      canonical
        ? `canonical: ${canonical.href}`
        : `Found ${canonicals.length} canonical tag(s); no single valid HTTP(S) canonical`,
    ],
    'Add a single absolute self-referencing <link rel="canonical" href="https://..."> pointing to the preferred URL.',
  );

  // 5. Headings
  const h1s = ctx.page.headings.filter((h) => h.level === 1 && h.text);
  const heading = h1s[0]?.text ?? "";
  const headingOverlap = overlapRatio(heading, body);
  const headingScore = !heading
    ? 0
    : (h1s.length === 1 ? 30 : 0) +
      (!genericLabel(heading) && textUnits(heading).norm >= 3 ? 30 : 0) +
      (headingOverlap >= 0.6
        ? 30
        : headingOverlap >= 0.3
          ? 15
          : headingOverlap > 0
            ? 5
            : 0) +
      (ctx.page.headings.some((h) => h.level === 2 && h.text) ? 10 : 0);
  add(
    "headings",
    "Primary H1 & Heading Hierarchy",
    "relevance",
    7,
    headingScore,
    [
      `${h1s.length} non-empty <h1> tag(s)`,
      ...h1s.slice(0, 3).map((item) => item.text),
      `H1-to-body token overlap: ${Math.round(headingOverlap * 100)}%`,
    ],
    "Use a single clear H1 matching the main topic and structure subsections with H2/H3 headings.",
  );

  // 6. Image alt text
  const images = root.querySelectorAll("img");
  const missingAlt = images.filter((img) => !img.hasAttribute("alt"));
  const genericAlt = images.filter((img) =>
    /^(?:image|photo|picture|img|圖片|照片)(?:\s*\d+)?$/i.test(
      (img.getAttribute("alt") ?? "").trim(),
    ),
  );
  const goodImages = images.length - missingAlt.length - genericAlt.length;
  add(
    "images",
    "Image Alternative Text",
    "technical",
    4,
    images.length ? (100 * goodImages) / images.length : null,
    [
      `${images.length} image(s); ${missingAlt.length} missing alt; ${genericAlt.length} generic alt`,
    ],
    'Provide descriptive alt text for informative images (or alt="" for purely decorative images).',
  );

  // 7. Readable HTML content
  const conciseExplanation =
    ctx.page.textUnits >= 40 &&
    (quality.concise ||
      (quality.developed.length > 0 && quality.detailed.length > 0));
  const available =
    quality.interfaceSupported ||
    ctx.page.textUnits >= MIN_READABLE_UNITS ||
    conciseExplanation;
  add(
    "content",
    "Readable Initial HTML Content",
    "content",
    15,
    available ? 100 : 0,
    [
      `${Math.round(ctx.page.textUnits)} word units in raw HTML (main/body, excluding nav/footer/hidden)`,
    ],
    "Render primary copy directly in server HTML so search and AI crawlers can read it without JavaScript.",
  );

  // 8. Content depth
  add(
    "content-depth",
    "Explanatory Depth",
    "content",
    15,
    quality.depth,
    [
      `${quality.unique.length} unique blocks (>=8 units); ${quality.developed.length} developed (>=25 units)`,
    ],
    "Expand core topics into developed explanatory passages covering methodology, scope, and practical context.",
  );

  // 9. Specificity
  add(
    "specificity",
    "Concrete Information & Specificity",
    "content",
    10,
    quality.specificity,
    [
      `${quality.detailed.length}/${quality.unique.length} blocks contain measurable metrics, scope, or procedures`,
    ],
    "Back general claims with concrete metrics, examples, specifications, conditions, or step-by-step details.",
  );

  // 10. Repetition
  add(
    "repetition",
    "Content Originality (Low Intra-Page Repetition)",
    "content",
    5,
    quality.diversity,
    [
      `Approximately ${Math.round(quality.repetition * 100)}% of analyzable sentences repeat on this page`,
    ],
    "Consolidate repeated slogans and boilerplate copy into unique, topic-specific explanations.",
  );

  // 11. Purpose fit
  add(
    "purpose-fit",
    "Page Purpose Alignment",
    "content",
    10,
    ctx.purpose.score,
    [
      `${PURPOSE_LABELS[ctx.purpose.type]}: ${ctx.purpose.reason}`,
      ...ctx.purpose.criteria.map(
        (c) => `${c.label}: ${c.found ? "present" : "missing"}`,
      ),
    ],
    `Add missing ${PURPOSE_LABELS[ctx.purpose.type]} cues: ${ctx.purpose.criteria
      .filter((c) => !c.found)
      .map((c) => c.label)
      .join(", ")}.`,
  );

  // 12. HTTPS
  add(
    "https",
    "HTTPS Transport",
    "technical",
    5,
    finalUrl.protocol === "https:" ? 100 : 0,
    [`Final URL: ${finalUrl.href}`],
    "Serve all public pages over HTTPS with a valid certificate and redirect HTTP to HTTPS.",
  );

  // 13. Mobile viewport
  const viewport =
    root
      .querySelectorAll("meta")
      .find((m) => (m.getAttribute("name") ?? "").toLowerCase() === "viewport")
      ?.getAttribute("content") ?? "";
  add(
    "viewport",
    "Mobile Viewport Meta",
    "technical",
    4,
    /width\s*=\s*device-width/i.test(viewport) ? 100 : 0,
    [viewport || "Missing <meta name=\"viewport\">"],
    'Add <meta name="viewport" content="width=device-width, initial-scale=1"> for mobile-friendly rendering.',
  );

  // 14. Structured data (JSON-LD diagnostic)
  add(
    "schema",
    "JSON-LD Structured Data (Diagnostic)",
    "technical",
    0,
    ctx.page.jsonLdTypes.length ? 100 : null,
    [
      ctx.page.jsonLdTypes.length
        ? `Detected types: ${[...new Set(ctx.page.jsonLdTypes)].join(", ")}`
        : "No valid JSON-LD blocks detected (diagnostic, non-penalizing)",
    ],
    "Add linked @graph JSON-LD (Organization, WebSite, WebPage) to disambiguate entities.",
  );

  // 15. XML Sitemap
  add(
    "sitemap",
    "XML Sitemap Discovery",
    "technical",
    3,
    ctx.fetch.sitemapPresent ? 100 : 0,
    [
      ctx.fetch.sitemapPresent
        ? "Valid /sitemap.xml detected (urlset or sitemapindex)"
        : "No valid root /sitemap.xml detected",
      ...ctx.robots.sitemaps.map((s) => `robots.txt Sitemap: ${s}`),
    ],
    "Publish a valid /sitemap.xml listing canonical indexable URLs and declare it in robots.txt.",
  );

  // 16. Language declaration
  add(
    "language",
    "HTML Language Attribute",
    "technical",
    2,
    ctx.page.lang ? 100 : 0,
    [ctx.page.lang ? `html lang="${ctx.page.lang}"` : "Missing lang attribute on <html>"],
    'Declare an accurate BCP-47 lang attribute on <html> (e.g. lang="en" or lang="zh-HK").',
  );

  // 17. Hreflang validity (diagnostic / scored when present)
  const hreflang = auditHreflang(html, finalUrl.href);
  add(
    "hreflang",
    "International / Bilingual hreflang Tags",
    "technical",
    2,
    hreflang.status === "missing"
      ? null
      : hreflang.status === "complete"
        ? 100
        : hreflang.status === "partial"
          ? 70
          : 25,
    hreflang.hasHreflang
      ? [
          `${hreflang.entries.length} hreflang tag(s); self-ref: ${hreflang.hasSelfReference ? "yes" : "no"}; x-default: ${hreflang.hasXDefault ? "yes" : "no"}`,
          ...hreflang.issues,
        ]
      : ["No hreflang alternate links declared (not required for single-locale sites)"],
    "Ensure every localized page has valid BCP-47 hreflang tags, a self-reference, and an x-default fallback.",
  );

  // 18. Open Graph & social preview completeness
  const social = extractSerpSocialPreview(html, finalUrl.href);
  const ogPresent = 5 - social.openGraph.missingFields.length;
  add(
    "open-graph",
    "Open Graph & Social Card Metadata",
    "relevance",
    3,
    Math.round((ogPresent / 5) * 100),
    social.openGraph.complete
      ? ["Complete Open Graph metadata (title, description, image, type, url)"]
      : [`Missing Open Graph fields: ${social.openGraph.missingFields.join(", ")}`],
    "Add og:title, og:description, og:image, og:type, og:url, and twitter:card tags for consistent social and AI previews.",
  );

  const categories: SeoCategoryScore[] = SEO_CATEGORIES.map((category) => {
    const applicable = checks.filter(
      (check) =>
        check.category === category.id &&
        check.status !== "not-applicable" &&
        check.weight > 0,
    );
    const totalWeight = applicable.reduce((sum, c) => sum + c.weight, 0);
    const earned = applicable.reduce(
      (sum, c) => sum + (c.weight * (c.score ?? 0)) / 100,
      0,
    );
    for (const check of applicable) {
      check.availablePoints = roundOne((category.weight * check.weight) / totalWeight);
      check.earnedPoints = roundOne(
        (check.availablePoints * (check.score ?? 0)) / 100,
      );
    }
    const catScore = totalWeight ? roundOne((earned / totalWeight) * 100) : 0;
    return {
      id: category.id,
      title: category.title,
      weight: category.weight,
      score: catScore,
      earned: roundOne(totalWeight ? (category.weight * earned) / totalWeight : 0),
    };
  });

  const rawScore = roundOne(
    categories.reduce((sum, cat) => sum + cat.earned, 0),
  );

  const caps: ScoreCap[] = [];
  if (indexBlocked) {
    caps.push({
      code: "index-blocked",
      maxScore: ctx.fetch.ok ? 20 : 0,
      reason:
        "Target page failed to load or declares noindex / Googlebot robots.txt block.",
    });
  }
  if (!available) {
    caps.push({
      code: "insufficient-content",
      maxScore: 20,
      reason:
        "Initial HTML body does not meet the minimum readable content threshold.",
    });
  }
  if (
    /^(?:coming soon|under construction|即將上線|建設中|網站維護中)$/i.test(
      heading.trim(),
    ) &&
    quality.developed.length <= 1 &&
    quality.detailed.length === 0
  ) {
    caps.push({
      code: "placeholder",
      maxScore: 20,
      reason: "Primary heading indicates a placeholder page without substantive copy.",
    });
  }
  for (const cap of contentCaps(quality)) {
    caps.push({ code: cap.code, maxScore: cap.cap, reason: cap.reason });
  }
  const pLimit = purposeCap(ctx.purpose);
  if (pLimit) {
    caps.push({ code: pLimit.code, maxScore: pLimit.cap, reason: pLimit.reason });
  }
  if (robotsUnknown) {
    caps.push({
      code: "unconfirmed-robots",
      maxScore: 69,
      reason: "robots.txt could not be confirmed (non-200/404 response).",
    });
  }

  const contentCategory = categories.find((c) => c.id === "content")!;
  const contentLimit = readinessCap(contentCategory.score);
  if (contentLimit !== null) {
    caps.push({
      code: "content-readiness",
      maxScore: contentLimit,
      reason: `Content Usability scored ${contentCategory.score}/100 (cap ${contentLimit}).`,
    });
  }
  for (const cat of categories.filter((c) => c.id !== "content")) {
    const maxScore = cat.score < 60 ? 69 : cat.score < 85 ? 89 : null;
    if (maxScore !== null) {
      caps.push({
        code: `critical-${cat.id}`,
        maxScore,
        reason: `${cat.title} scored ${cat.score}/100 (cap ${maxScore}).`,
      });
    }
  }

  const score = roundOne(
    caps.reduce((current, cap) => Math.min(current, cap.maxScore), rawScore),
  );

  return {
    version: SEO_RULES_VERSION,
    score,
    rawScore,
    grade: gradeForScore(score),
    finalUrl: finalUrl.href,
    checks,
    categories,
    caps,
    content: {
      textUnits: Math.round(ctx.page.textUnits),
      paragraphs: ctx.page.paragraphs.length,
      preview: ctx.page.text.slice(0, 240),
    },
  };
}
