import { parse } from "node-html-parser";
import { isExplicitlyHidden, parseHtml } from "./html.js";
import { collapseWhitespace, truncateClean } from "./text.js";
import type { AuditPriority } from "./types.js";
import { normalizeUrl } from "./url.js";

export const RENDER_GAP_VERSION = "render-gap-v1" as const;

export type RenderGapMode = "live_browser" | "static_heuristic";
export type RenderGapRiskLevel = "ssr_safe" | "partial_gap" | "csr_blind_spot";

export interface HeadingSnapshot {
  level: 1 | 2 | 3;
  text: string;
}

export interface DomSnapshot {
  wordUnits: number;
  headingCount: number;
  headings: HeadingSnapshot[];
  linkCount: number;
  schemaTypes: string[];
  title: string | null;
  excerpt: string;
}

export interface HiddenFromAiDiff {
  hiddenHeadings: string[];
  hiddenSchemaTypes: string[];
  hiddenWordDelta: number;
  hiddenLinkDelta: number;
}

export interface StaticCsrSignals {
  hasEmptyMountShell: boolean;
  mountSelectors: string[];
  hasNoscriptWarning: boolean;
  scriptBytes: number;
  textBytes: number;
  scriptToTextRatio: number;
  detectedFrameworks: string[];
  indicators: string[];
}

export interface RenderGapRecommendation {
  id: string;
  priority: AuditPriority;
  title: string;
  detail: string;
}

export interface RenderGapReport {
  version: typeof RENDER_GAP_VERSION;
  url: string;
  finalUrl: string;
  host: string;
  analyzedAt: string;
  cached: boolean;
  analysis: "deterministic";
  tokenUsage: 0;
  mode: RenderGapMode;
  fallbackReason?: string;
  renderDurationMs: number | null;
  riskLevel: RenderGapRiskLevel;
  jsDependencyPercent: number | null;
  titleChangedByJs: boolean;
  raw: DomSnapshot;
  rendered: DomSnapshot | null;
  hiddenFromAi: HiddenFromAiDiff;
  staticSignals: StaticCsrSignals;
  verdict: string;
  recommendations: RenderGapRecommendation[];
}

export type StaticRenderGapReport = RenderGapReport & {
  mode: "static_heuristic";
  rendered: null;
  jsDependencyPercent: null;
};

/** Extracts comparable SEO + GEO DOM snapshot from raw or JS-rendered HTML. */
export function extractDomSnapshot(html: string, baseUrl: URL): DomSnapshot {
  const parsed = parseHtml(html);
  const headings: HeadingSnapshot[] = parsed.headings
    .filter((h) => h.level >= 1 && h.level <= 3 && h.text.trim() !== "")
    .map((h) => ({
      level: h.level as 1 | 2 | 3,
      text: collapseWhitespace(h.text),
    }));

  const root = parse(html);
  for (const node of root.querySelectorAll("script, style, noscript, template")) {
    node.remove();
  }
  for (const node of root.querySelectorAll("[hidden], [aria-hidden], [style]")) {
    if (isExplicitlyHidden(node)) node.remove();
  }

  const internalLinks = new Set<string>();
  for (const anchor of root.querySelectorAll("a[href]")) {
    const rawHref = anchor.getAttribute("href")?.trim();
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      /^(?:mailto:|tel:|javascript:|data:)/i.test(rawHref)
    ) {
      continue;
    }
    try {
      const resolved = new URL(rawHref, baseUrl);
      const norm = normalizeUrl(resolved.href);
      if (!norm || norm.origin !== baseUrl.origin) continue;
      const key =
        norm.pathname.length > 1 && norm.pathname.endsWith("/")
          ? `${norm.origin}${norm.pathname.slice(0, -1)}${norm.search}`
          : norm.href;
      internalLinks.add(key);
    } catch {
      // Ignore malformed hrefs
    }
  }

  const schemaTypes = [
    ...new Set(parsed.jsonLdTypes.map((t) => collapseWhitespace(t)).filter(Boolean)),
  ];

  return {
    wordUnits: Math.round(parsed.textUnits),
    headingCount: headings.length,
    headings: headings.slice(0, 40),
    linkCount: internalLinks.size,
    schemaTypes,
    title: parsed.title ? collapseWhitespace(parsed.title) : null,
    excerpt: truncateClean(parsed.text, 280),
  };
}

/** Pure static CSR blind-spot risk detector (empty SPA shells, script-to-text ratio, noscript gates). */
export function analyzeStaticCsrSignals(
  html: string,
  rawSnapshot?: DomSnapshot,
): StaticCsrSignals {
  const root = parse(html);
  const parsed = parseHtml(html);
  const wordUnits = rawSnapshot?.wordUnits ?? Math.round(parsed.textUnits);

  const mountChecks = [
    { selector: "#root", label: "#root" },
    { selector: "#app", label: "#app" },
    { selector: "#__next", label: "#__next" },
    { selector: "#__nuxt", label: "#__nuxt" },
    { selector: "app-root", label: "<app-root>" },
    { selector: "#svelte", label: "#svelte" },
  ];

  const mountSelectors: string[] = [];
  for (const check of mountChecks) {
    const el = root.querySelector(check.selector);
    if (!el) continue;
    const innerText = collapseWhitespace(el.text);
    if (innerText.length < 20) {
      mountSelectors.push(check.label);
    }
  }
  const hasEmptyMountShell = mountSelectors.length > 0;

  const noscriptText = root
    .querySelectorAll("noscript")
    .map((n) => collapseWhitespace(n.text))
    .join(" ");
  const hasNoscriptWarning =
    /(?:enable javascript|requires? javascript|javascript (?:is )?disabled|需要啟用\s*javascript|開啟\s*javascript)/i.test(
      noscriptText,
    );

  const frameworks = new Set<string>();
  const lowerHtml = html.toLowerCase();
  if (
    root.querySelector("#__next") ||
    lowerHtml.includes("__next_data__") ||
    lowerHtml.includes("/_next/static/")
  ) {
    frameworks.add("Next.js");
  }
  if (root.querySelector("#__nuxt") || lowerHtml.includes("__nuxt")) {
    frameworks.add("Nuxt");
  }
  if (
    root.querySelector("#root") ||
    lowerHtml.includes("react-dom") ||
    lowerHtml.includes("vite/client")
  ) {
    frameworks.add("React / SPA");
  }
  if (root.querySelector("#app") && !frameworks.has("Nuxt")) {
    frameworks.add("Vue / SPA");
  }
  if (root.querySelector("app-root") || lowerHtml.includes("ng-version")) {
    frameworks.add("Angular");
  }
  if (root.querySelector("#svelte") || lowerHtml.includes("__sveltekit")) {
    frameworks.add("SvelteKit");
  }

  const totalBytes = parsed.textBytes + parsed.scriptBytes;
  const scriptToTextRatio =
    totalBytes === 0
      ? 0
      : Math.round((parsed.scriptBytes / totalBytes) * 100) / 100;

  const indicators: string[] = [];
  if (hasEmptyMountShell) {
    indicators.push(
      `Empty SPA mount container detected (${mountSelectors.join(", ")})`,
    );
  }
  if (hasNoscriptWarning) {
    indicators.push(
      "<noscript> warns visitors to enable JavaScript to view content",
    );
  }
  if (scriptToTextRatio >= 0.85 && parsed.scriptBytes >= 4000) {
    indicators.push(
      `High script-to-text ratio (${Math.round(scriptToTextRatio * 100)}% JavaScript payload vs raw HTML text)`,
    );
  }
  if (wordUnits < 40) {
    indicators.push(
      `Very thin initial HTML body (${wordUnits} word units before JS)`,
    );
  }
  if (indicators.length === 0) {
    indicators.push(
      "Substantial readable HTML text is present before JavaScript execution",
    );
  }

  return {
    hasEmptyMountShell,
    mountSelectors,
    hasNoscriptWarning,
    scriptBytes: parsed.scriptBytes,
    textBytes: parsed.textBytes,
    scriptToTextRatio,
    detectedFrameworks: [...frameworks],
    indicators,
  };
}

function buildRecommendations(
  mode: RenderGapMode,
  riskLevel: RenderGapRiskLevel,
  jsDep: number | null,
  hidden: HiddenFromAiDiff,
  staticSignals: StaticCsrSignals,
  titleChangedByJs: boolean,
): RenderGapRecommendation[] {
  const recs: RenderGapRecommendation[] = [];

  if (riskLevel === "csr_blind_spot") {
    recs.push({
      id: "enable-ssr-ssg",
      priority: "P1",
      title: "Server-render (SSR / SSG) core copy and headings into initial HTML",
      detail:
        mode === "live_browser" && jsDep !== null
          ? `${jsDep}% of rendered words (${hidden.hiddenWordDelta} word units) only appear after JavaScript executes. Non-JS AI crawlers like OAI-SearchBot, Claude-SearchBot, and PerplexityBot will miss them.`
          : "An empty SPA shell with minimal raw HTML copy puts the page at high risk of appearing blank to non-JS AI crawlers.",
    });
  }

  if (hidden.hiddenSchemaTypes.length > 0) {
    recs.push({
      id: "ssr-jsonld",
      priority: "P1",
      title: `Emit ${hidden.hiddenSchemaTypes.join(", ")} JSON-LD in server HTML instead of client JS`,
      detail:
        "JSON-LD injected client-side is invisible to raw-HTML AI bots and delays search engine entity indexing.",
    });
  }

  if (hidden.hiddenHeadings.length > 0) {
    recs.push({
      id: "ssr-headings",
      priority: riskLevel === "csr_blind_spot" ? "P1" : "P2",
      title: `Pre-render ${hidden.hiddenHeadings.length} JS-only heading(s) in initial HTML`,
      detail: `Headings such as "${hidden.hiddenHeadings.slice(0, 2).join('", "')}" are absent from raw HTML, weakening topic extraction.`,
    });
  }

  if (hidden.hiddenLinkDelta >= 5) {
    recs.push({
      id: "ssr-navigation-links",
      priority: "P2",
      title: `Render primary internal <a href> links in HTML (+${hidden.hiddenLinkDelta} links currently JS-only)`,
      detail:
        "Raw-HTML crawlers rely on server-rendered anchor tags to discover subpages, docs, and product pages.",
    });
  }

  if (titleChangedByJs) {
    recs.push({
      id: "ssr-title-meta",
      priority: "P2",
      title: "Emit final <title> and meta tags on the server instead of mutating via JS",
      detail:
        "Client-side title updates are missed by crawlers that only parse the initial HTTP HTML response.",
    });
  }

  if (mode === "static_heuristic" && staticSignals.hasNoscriptWarning) {
    recs.push({
      id: "remove-js-gate",
      priority: "P1",
      title: "Serve readable HTML content without requiring client-side JavaScript",
      detail:
        "Pages showing a JavaScript-required <noscript> warning signal client-only rendering to crawlers.",
    });
  }

  if (recs.length === 0) {
    recs.push({
      id: "maintain-ssr-parity",
      priority: "P3",
      title: "Raw HTML and rendered content are aligned — keep SSR parity in CI",
      detail:
        "AI search crawlers receive the same core copy, headings, links, and JSON-LD as human visitors.",
    });
  }

  return recs.slice(0, 4);
}

/** Pure diff builder comparing raw HTML against optional live JS-rendered HTML. */
export function computeRenderGapReport(params: {
  requestedUrl: URL;
  finalUrl: URL;
  rawHtml: string;
  renderedHtml: string | null;
  renderDurationMs: number | null;
  fallbackReason?: string;
  analyzedAt?: string;
}): RenderGapReport {
  const {
    requestedUrl,
    finalUrl,
    rawHtml,
    renderedHtml,
    renderDurationMs,
    fallbackReason,
  } = params;
  const analyzedAt = params.analyzedAt ?? new Date().toISOString();

  const raw = extractDomSnapshot(rawHtml, finalUrl);
  const staticSignals = analyzeStaticCsrSignals(rawHtml, raw);
  const host = finalUrl.hostname.toLowerCase();

  if (renderedHtml !== null) {
    const rendered = extractDomSnapshot(renderedHtml, finalUrl);
    const hiddenWordDelta = Math.max(0, rendered.wordUnits - raw.wordUnits);
    const jsDependencyPercent =
      rendered.wordUnits === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              100,
              Math.round(
                ((rendered.wordUnits - raw.wordUnits) / rendered.wordUnits) *
                  100,
              ),
            ),
          );

    const rawHeadingKeys = new Set(raw.headings.map((h) => h.text.toLowerCase()));
    const hiddenHeadings: string[] = [];
    const seenHidden = new Set<string>();
    for (const h of rendered.headings) {
      const key = h.text.toLowerCase();
      if (!rawHeadingKeys.has(key) && !seenHidden.has(key)) {
        seenHidden.add(key);
        hiddenHeadings.push(h.text);
      }
    }

    const rawSchemaKeys = new Set(raw.schemaTypes.map((s) => s.toLowerCase()));
    const hiddenSchemaTypes = rendered.schemaTypes.filter(
      (s) => !rawSchemaKeys.has(s.toLowerCase()),
    );
    const hiddenLinkDelta = Math.max(0, rendered.linkCount - raw.linkCount);
    const titleChangedByJs = Boolean(
      rendered.title && rendered.title.trim() !== (raw.title ?? "").trim(),
    );

    const hiddenFromAi: HiddenFromAiDiff = {
      hiddenHeadings: hiddenHeadings.slice(0, 15),
      hiddenSchemaTypes,
      hiddenWordDelta,
      hiddenLinkDelta,
    };

    let riskLevel: RenderGapRiskLevel = "ssr_safe";
    if (
      jsDependencyPercent >= 50 ||
      (raw.wordUnits < 40 && rendered.wordUnits >= 80) ||
      (raw.headingCount === 0 &&
        rendered.headingCount >= 2 &&
        jsDependencyPercent >= 35)
    ) {
      riskLevel = "csr_blind_spot";
    } else if (
      jsDependencyPercent >= 15 ||
      hiddenSchemaTypes.length > 0 ||
      hiddenHeadings.length >= 2 ||
      hiddenLinkDelta >= 5
    ) {
      riskLevel = "partial_gap";
    }

    let verdict: string;
    if (riskLevel === "csr_blind_spot") {
      verdict = `AI Bot Blind Spot: ${jsDependencyPercent}% of rendered content (${hiddenWordDelta} word units${hiddenHeadings.length ? `, ${hiddenHeadings.length} heading(s)` : ""}${hiddenSchemaTypes.length ? `, ${hiddenSchemaTypes.join("/")} schema` : ""}) is invisible in raw HTML.`;
    } else if (riskLevel === "partial_gap") {
      verdict = `Partial JS Rendering Gap: ${jsDependencyPercent}% of rendered content (${hiddenWordDelta} word units), ${hiddenHeadings.length} heading(s), and ${hiddenSchemaTypes.length} schema type(s) depend on client-side JS.`;
    } else {
      verdict = `SSR Safe for AI Bots: Raw HTML exposes ${100 - jsDependencyPercent}% of browser-rendered content (${raw.wordUnits} vs ${rendered.wordUnits} word units).`;
    }

    return {
      version: RENDER_GAP_VERSION,
      url: requestedUrl.href,
      finalUrl: finalUrl.href,
      host,
      analyzedAt,
      cached: false,
      analysis: "deterministic",
      tokenUsage: 0,
      mode: "live_browser",
      renderDurationMs,
      riskLevel,
      jsDependencyPercent,
      titleChangedByJs,
      raw,
      rendered,
      hiddenFromAi,
      staticSignals,
      verdict,
      recommendations: buildRecommendations(
        "live_browser",
        riskLevel,
        jsDependencyPercent,
        hiddenFromAi,
        staticSignals,
        titleChangedByJs,
      ),
    };
  }

  let riskLevel: RenderGapRiskLevel = "ssr_safe";
  if (
    (staticSignals.hasEmptyMountShell && raw.wordUnits < 40) ||
    (staticSignals.hasNoscriptWarning && raw.wordUnits < 40) ||
    (raw.wordUnits < 25 &&
      staticSignals.scriptBytes >= 5000 &&
      staticSignals.scriptToTextRatio >= 0.85)
  ) {
    riskLevel = "csr_blind_spot";
  } else if (
    staticSignals.hasEmptyMountShell ||
    staticSignals.hasNoscriptWarning ||
    (raw.wordUnits < 100 && staticSignals.scriptToTextRatio >= 0.8)
  ) {
    riskLevel = "partial_gap";
  }

  const hiddenFromAi: HiddenFromAiDiff = {
    hiddenHeadings: [],
    hiddenSchemaTypes: [],
    hiddenWordDelta: 0,
    hiddenLinkDelta: 0,
  };

  let verdict: string;
  if (riskLevel === "csr_blind_spot") {
    verdict =
      "High CSR Blind-Spot Risk (Static Heuristic): Empty SPA mount shell or JavaScript gate detected with minimal raw HTML copy.";
  } else if (riskLevel === "partial_gap") {
    verdict =
      "Moderate JS Dependency Risk (Static Heuristic): Heavy script payload or SPA mount patterns detected alongside partial raw HTML.";
  } else {
    verdict = `Likely SSR Safe (Static Heuristic): Raw HTML already contains ${raw.wordUnits} readable word units and ${raw.headingCount} heading(s) without empty SPA shell signals.`;
  }

  return {
    version: RENDER_GAP_VERSION,
    url: requestedUrl.href,
    finalUrl: finalUrl.href,
    host,
    analyzedAt,
    cached: false,
    analysis: "deterministic",
    tokenUsage: 0,
    mode: "static_heuristic",
    fallbackReason:
      fallbackReason ??
      "Static HTML analysis only; no headless browser execution was performed.",
    renderDurationMs: null,
    riskLevel,
    jsDependencyPercent: null,
    titleChangedByJs: false,
    raw,
    rendered: null,
    hiddenFromAi,
    staticSignals,
    verdict,
    recommendations: buildRecommendations(
      "static_heuristic",
      riskLevel,
      null,
      hiddenFromAi,
      staticSignals,
      false,
    ),
  };
}

/**
 * Pure universal static CSR blind-spot risk detector (works in Node.js 22 & Cloudflare Workers).
 */
export function analyzeStaticRenderGap(
  html: string,
  url: string | URL,
): StaticRenderGapReport {
  const parsed =
    url instanceof URL
      ? url
      : normalizeUrl(url) ?? new URL("https://example.com/");
  return computeRenderGapReport({
    requestedUrl: parsed,
    finalUrl: parsed,
    rawHtml: html,
    renderedHtml: null,
    renderDurationMs: null,
  }) as StaticRenderGapReport;
}
