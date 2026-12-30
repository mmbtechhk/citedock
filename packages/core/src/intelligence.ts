import { analyzeAiEcosystem, type AiEcosystemReport } from "./ai-ecosystem.js";
import type { AuditContext } from "./context.js";
import { analyzeSeo2027, type Seo2027Report } from "./seo-2027.js";

export const INTELLIGENCE_VERSION = "intel-2027-v1" as const;

export type ReadinessBadge =
  | "ai_ready"
  | "partial_ready"
  | "needs_work"
  | "blocked";

export type HighlightCategory =
  | "ai_crawlers"
  | "llms_txt"
  | "content_signals"
  | "hreflang"
  | "entity_graph"
  | "cwv_security"
  | "serp_social"
  | "citation_ready";

export interface ReadinessHighlight {
  id: string;
  category: HighlightCategory;
  severity?: "high" | "medium" | "low";
  title: string;
  detail: string;
}

export interface Readiness2027Summary {
  score: number;
  badge: ReadinessBadge;
  label: string;
  topWins: ReadinessHighlight[];
  topRisks: ReadinessHighlight[];
}

export interface AuditIntelligence {
  version: typeof INTELLIGENCE_VERSION;
  aiEcosystem: AiEcosystemReport;
  seo2027: Seo2027Report;
  readinessSummary: Readiness2027Summary;
}

function scoreSerpSocial(seo: Seo2027Report): number {
  let pts = 0;
  if (seo.serpSocial.serp.titleStatus === "optimal") pts += 30;
  else if (seo.serpSocial.serp.title) pts += 15;
  if (seo.serpSocial.serp.descriptionStatus === "optimal") pts += 25;
  else if (seo.serpSocial.serp.description) pts += 12;
  if (seo.serpSocial.openGraph.complete) pts += 25;
  else if (seo.serpSocial.openGraph.missingFields.length <= 2) pts += 12;
  if (seo.serpSocial.twitterCard.complete) pts += 20;
  else if (seo.serpSocial.twitterCard.card) pts += 10;
  return Math.min(100, pts);
}

function buildReadinessSummary(
  fetchOk: boolean,
  ai: AiEcosystemReport,
  seo: Seo2027Report,
): Readiness2027Summary {
  const searchRatio =
    ai.summary.searchTotal > 0
      ? ai.summary.searchAllowed / ai.summary.searchTotal
      : 0;
  const agentRatio =
    ai.summary.agentTotal > 0
      ? ai.summary.agentAllowed / ai.summary.agentTotal
      : 0;

  const crawlerScore = Math.round(searchRatio * 67 + agentRatio * 33);
  const llmsScore = ai.llmsTxt.present
    ? ai.llmsTxt.score
    : ai.llmsTxt.markdownDiscovery.hasMarkdownAlternateLink
      ? 40
      : 0;
  const entityScore = seo.entityGraph.eeatScore;
  const cwvScore = seo.cwvReadiness.readinessScore;
  const serpScore = scoreSerpSocial(seo);
  const citationScore = seo.citationSignals.citabilitySignalScore;

  const rawScore = Math.round(
    crawlerScore * 0.3 +
      llmsScore * 0.1 +
      entityScore * 0.2 +
      cwvScore * 0.15 +
      serpScore * 0.1 +
      citationScore * 0.15,
  );

  const isBlocked =
    !fetchOk ||
    ai.summary.policyProfile === "blocked_all" ||
    ai.contentSignals.metaDirectives.noindex;

  const score = !fetchOk
    ? 0
    : isBlocked
      ? Math.min(rawScore, 25)
      : Math.max(0, Math.min(100, rawScore));

  let badge: ReadinessBadge;
  let label: string;
  if (isBlocked) {
    badge = "blocked";
    label = "Blocked for AI Search";
  } else if (score >= 78) {
    badge = "ai_ready";
    label = "2027 AI Search Ready";
  } else if (score >= 52) {
    badge = "partial_ready";
    label = "Partially Ready";
  } else {
    badge = "needs_work";
    label = "Needs 2027 Optimization";
  }

  const wins: (ReadinessHighlight & { weight: number })[] = [];
  const risks: (ReadinessHighlight & { weight: number })[] = [];

  if (ai.summary.policyProfile === "blocked_all") {
    risks.push({
      id: "risk-search-bots-blocked",
      category: "ai_crawlers",
      severity: "high",
      weight: 100,
      title: "All 5 AI Search crawlers are blocked in robots.txt",
      detail:
        "OAI-SearchBot, Claude-SearchBot, PerplexityBot, Googlebot, and Bingbot cannot crawl this path.",
    });
  } else if (ai.summary.searchAllowed < ai.summary.searchTotal) {
    const blockedNames = ai.crawlers
      .filter((c) => c.category === "search" && !c.currentPathAllowed)
      .map((c) => c.agent)
      .join(", ");
    risks.push({
      id: "risk-partial-search-bots-blocked",
      category: "ai_crawlers",
      severity: "high",
      weight: 90,
      title: `${ai.summary.searchTotal - ai.summary.searchAllowed} AI Search crawler(s) blocked`,
      detail: `Blocked on this path: ${blockedNames}. Allow search crawlers while governing model-training bots separately.`,
    });
  } else if (ai.summary.policyProfile === "search_only") {
    wins.push({
      id: "win-search-only-policy",
      category: "ai_crawlers",
      weight: 95,
      title: "Granular 2027 AI Policy: Search & Agents open, Training governed",
      detail: `All 5 AI search bots & 4 live agents allowed while ${ai.summary.trainingBlocked}/5 training bots are restricted.`,
    });
  } else if (
    ai.summary.searchAllowed === ai.summary.searchTotal &&
    ai.summary.agentAllowed === ai.summary.agentTotal
  ) {
    wins.push({
      id: "win-all-search-agents-allowed",
      category: "ai_crawlers",
      weight: 85,
      title: "All 9 AI Search & Live User Agent bots allowed",
      detail:
        "ChatGPT Search, Claude Search, Perplexity, Google, Bing, and live user agents can access this URL.",
    });
  }

  if (
    ai.contentSignals.metaDirectives.noindex ||
    ai.contentSignals.metaDirectives.nosnippet ||
    ai.contentSignals.metaDirectives.maxSnippet === 0
  ) {
    risks.push({
      id: "risk-meta-snippet-restriction",
      category: "content_signals",
      severity: "high",
      weight: 95,
      title: "Meta robots or X-Robots-Tag restricts indexing or snippets",
      detail:
        "Detected noindex, nosnippet, or max-snippet:0 — prevents search engines and AI overviews from quoting this page.",
    });
  }

  if (ai.llmsTxt.status === "valid") {
    wins.push({
      id: "win-llms-txt-valid",
      category: "llms_txt",
      weight: 80,
      title: `Well-structured /llms.txt (Grade ${ai.llmsTxt.grade}, ${ai.llmsTxt.score}/100)`,
      detail: `Includes H1 title, summary, ${ai.llmsTxt.h2SectionCount} section(s), and ${ai.llmsTxt.markdownLinkCount} Markdown link(s).`,
    });
  } else if (ai.llmsTxt.status === "invalid_html") {
    risks.push({
      id: "risk-llms-txt-html",
      category: "llms_txt",
      severity: "medium",
      weight: 78,
      title: "/llms.txt serves HTML fallback instead of Markdown",
      detail:
        "Serve a plain-text UTF-8 /llms.txt file with # Title, > Summary, and ## Key Pages so AI agents can parse it cleanly.",
    });
  } else if (ai.llmsTxt.status === "missing") {
    risks.push({
      id: "risk-llms-txt-missing",
      category: "llms_txt",
      severity: "medium",
      weight: 68,
      title: "No /llms.txt AI discovery manifest found",
      detail:
        "Adding a structured /llms.txt gives AI agents a curated map of your authoritative pages and docs.",
    });
  }

  if (
    seo.entityGraph.hasIdCrossLinking &&
    seo.entityGraph.hasAuthoritativeSameAs
  ) {
    wins.push({
      id: "win-entity-graph",
      category: "entity_graph",
      weight: 88,
      title: "Linked JSON-LD Entity Graph with authoritative sameAs profiles",
      detail: `Found ${seo.entityGraph.schemaTypes.length} schema type(s) with @id cross-links and ${seo.entityGraph.authoritativeSameAs.length} authoritative sameAs link(s).`,
    });
  } else if (seo.entityGraph.validBlockCount === 0) {
    risks.push({
      id: "risk-no-jsonld",
      category: "entity_graph",
      severity: "medium",
      weight: 82,
      title: "No valid JSON-LD Entity Graph detected",
      detail:
        "Add linked @graph JSON-LD (Organization, WebSite, WebPage/FAQPage) with @id and sameAs links to clarify brand identity.",
    });
  } else if (!seo.entityGraph.hasIdCrossLinking) {
    risks.push({
      id: "risk-unlinked-jsonld",
      category: "entity_graph",
      severity: "low",
      weight: 60,
      title: "JSON-LD entities lack @id cross-linking or authoritative sameAs",
      detail:
        "Connect Organization, WebSite, and WebPage via @id references and include Wikidata, Wikipedia, GitHub, or LinkedIn sameAs URLs.",
    });
  }

  if (seo.hreflang.status === "issues") {
    risks.push({
      id: "risk-hreflang-invalid",
      category: "hreflang",
      severity: "medium",
      weight: 76,
      title: "Invalid or duplicate hreflang tags detected",
      detail: seo.hreflang.issues[0] ?? "Fix BCP-47 hreflang syntax.",
    });
  } else if (
    seo.hreflang.status === "complete" &&
    seo.hreflang.bilingualCoverage.isBilingualEnCjk
  ) {
    wins.push({
      id: "win-bilingual-hreflang",
      category: "hreflang",
      weight: 78,
      title: "Complete bilingual EN / CJK hreflang setup",
      detail: `Valid BCP-47 alternates (${seo.hreflang.entries.length} tags) with self-reference and x-default fallback.`,
    });
  }

  if (
    seo.cwvReadiness.renderBlockingHeadScripts > 0 ||
    seo.cwvReadiness.imagesMissingDimensions > 0
  ) {
    risks.push({
      id: "risk-cwv-html",
      category: "cwv_security",
      severity: "medium",
      weight: 72,
      title: "Core Web Vitals HTML risk (blocking scripts or unsized images)",
      detail: `${seo.cwvReadiness.renderBlockingHeadScripts} render-blocking <head> script(s); ${seo.cwvReadiness.imagesMissingDimensions}/${seo.cwvReadiness.imagesTotal} image(s) missing width/height.`,
    });
  } else if (seo.cwvReadiness.readinessScore >= 85) {
    wins.push({
      id: "win-cwv-clean",
      category: "cwv_security",
      weight: 72,
      title: `Clean CWV & Security HTML baseline (${seo.cwvReadiness.readinessScore}/100)`,
      detail: `Zero render-blocking head scripts, sized images, HTTPS, and ${seo.cwvReadiness.securityHeaders.presentCount}/4 key security headers.`,
    });
  }

  if (seo.citationSignals.citabilitySignalScore >= 75) {
    wins.push({
      id: "win-citation-signals",
      category: "citation_ready",
      weight: 84,
      title: "Strong citation-ready content formatting for LLMs",
      detail: `${seo.citationSignals.directAnswerLeads} direct-answer lead(s), ${seo.citationSignals.numericFactsCount} concrete metric(s), ${seo.citationSignals.faqPatternCount} Q&A pair(s).`,
    });
  } else if (seo.citationSignals.citabilitySignalScore < 40) {
    risks.push({
      id: "risk-low-citation-signals",
      category: "citation_ready",
      severity: "medium",
      weight: 74,
      title: "Few extractable citation-ready blocks (facts, tables, FAQs)",
      detail:
        "Add direct-answer opening sentences, concrete numbers, comparison tables, or FAQ blocks that LLMs can cite verbatim.",
    });
  }

  if (!seo.serpSocial.openGraph.complete) {
    risks.push({
      id: "risk-incomplete-og",
      category: "serp_social",
      severity: "low",
      weight: 55,
      title: "Incomplete Open Graph social card metadata",
      detail: `Missing: ${seo.serpSocial.openGraph.missingFields.join(", ")}.`,
    });
  }

  const stripWeight = ({
    weight: _w,
    ...rest
  }: ReadinessHighlight & { weight: number }): ReadinessHighlight => {
    void _w;
    return rest;
  };

  return {
    score,
    badge,
    label,
    topWins: wins
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map(stripWeight),
    topRisks: risks
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map(stripWeight),
  };
}

export function buildIntelligence(
  ctx: AuditContext,
  options?: { now?: Date },
): AuditIntelligence {
  let pathname = "/";
  try {
    const parsed = new URL(ctx.fetch.finalUrl);
    pathname = parsed.pathname + parsed.search;
  } catch {
    pathname = "/";
  }

  const aiEcosystem = analyzeAiEcosystem({
    robotsText: ctx.fetch.robotsText,
    robotsStatus: ctx.fetch.robotsStatus,
    path: pathname,
    html: ctx.fetch.html,
    xRobotsTag: ctx.fetch.xRobotsTag,
    llmsTxtBody: ctx.fetch.llmsTxt,
    llmsTxtStatus: ctx.fetch.llmsTxtStatus,
    llmsFullTxtPresent: ctx.fetch.llmsFullTxtPresent,
    markdownHeaderSupported: ctx.fetch.markdownHeaderSupported,
  });

  const seo2027 = analyzeSeo2027({
    html: ctx.fetch.html ?? "",
    finalUrl: ctx.fetch.finalUrl,
    securityHeaders: ctx.fetch.securityHeaders,
    redirectCount: ctx.fetch.redirectChain.length,
    now: options?.now,
  });

  const readinessSummary = buildReadinessSummary(
    ctx.fetch.ok,
    aiEcosystem,
    seo2027,
  );

  return {
    version: INTELLIGENCE_VERSION,
    aiEcosystem,
    seo2027,
    readinessSummary,
  };
}
