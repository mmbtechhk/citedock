import type {
  AiPolicyProfile,
  LlmsTxtGrade,
  LlmsTxtStatus,
} from "./ai-ecosystem.js";
import { auditUrl, type AuditReport, type AuditUrlOptions } from "./audit.js";
import type { AuditIntelligence, ReadinessBadge } from "./intelligence.js";
import type { SerpFieldStatus } from "./seo-2027.js";
import {
  GEO_DIMENSION_IDS,
  GEO_DIMENSION_LABELS,
  roundOne,
  type AuditEffort,
  type AuditGrade,
  type AuditPriority,
  type GeoDimensionId,
  type PagePurposeId,
} from "./types.js";
import { assertPublicUrl } from "./url.js";

export type ComparisonSide = "you" | "competitor" | "tie";

export interface IntelligenceHighlights {
  readinessScore: number;
  readinessBadge: ReadinessBadge;
  readinessLabel: string;
  aiSearchAllowed: number;
  aiSearchTotal: number;
  aiAgentsAllowed: number;
  aiAgentsTotal: number;
  aiTrainingAllowed: number;
  aiTrainingBlocked: number;
  aiTrainingTotal: number;
  policyProfile: AiPolicyProfile;
  llmsTxtPresent: boolean;
  llmsTxtStatus: LlmsTxtStatus;
  llmsTxtScore: number;
  llmsTxtGrade: LlmsTxtGrade;
  llmsFullTxtPresent: boolean;
  schemaTypes: string[];
  hasIdCrossLinking: boolean;
  hasAuthoritativeSameAs: boolean;
  authorPresent: boolean;
  freshnessStatus: "fresh" | "aging" | "stale" | "missing";
  eeatScore: number;
  hreflangStatus: "complete" | "partial" | "issues" | "missing";
  hreflangCount: number;
  isBilingualEnCjk: boolean;
  cwvReadinessScore: number;
  renderBlockingHeadScripts: number;
  imagesMissingDimensions: number;
  citationSignalScore: number;
  faqPatternCount: number;
  serpTitleStatus: SerpFieldStatus;
  ogComplete: boolean;
}

export interface ComparedSiteSummary {
  url: string;
  finalUrl: string;
  host: string;
  auditedAt: string;
  overallScore: number;
  overallGrade: AuditGrade;
  geoScore: number;
  geoGrade: AuditGrade;
  seoScore: number;
  seoGrade: AuditGrade;
  readinessScore: number;
  dimensions: Record<GeoDimensionId, number>;
  purpose: PagePurposeId;
  highlights: IntelligenceHighlights;
  report: AuditReport;
}

export interface DimensionDelta {
  dimension: GeoDimensionId;
  label: string;
  yourScore: number;
  competitorScore: number;
  delta: number;
  winner: ComparisonSide;
}

export interface ComparisonMatrixRow {
  id: string;
  category: "crawlers" | "llms" | "schema" | "entity" | "seo";
  label: string;
  yourValue: string;
  competitorValue: string;
  yourStatus: "pass" | "warn" | "fail" | "neutral";
  competitorStatus: "pass" | "warn" | "fail" | "neutral";
  advantage: ComparisonSide;
}

export interface ComparisonInsight {
  id: string;
  area: string;
  title: string;
  detail: string;
  impactDelta: number;
}

export interface OvertakeAction {
  rank: 1 | 2 | 3;
  id: string;
  priority: AuditPriority;
  effort: AuditEffort;
  estimatedGain: number;
  dimension: GeoDimensionId | "seo" | "ai-ecosystem";
  title: string;
  why: string;
  fixKitArtifact?: "llms-txt" | "robots-txt" | "json-ld" | "meta-head";
}

export interface ComparisonReport {
  comparedAt: string;
  analysis: "deterministic";
  tokenUsage: 0;
  winner: {
    overall: ComparisonSide;
    geo: ComparisonSide;
    seo: ComparisonSide;
    readiness: ComparisonSide;
    geoDelta: number;
    seoDelta: number;
    readinessDelta: number;
  };
  your: ComparedSiteSummary;
  competitor: ComparedSiteSummary;
  dimensionDeltas: DimensionDelta[];
  matrix: ComparisonMatrixRow[];
  wins: ComparisonInsight[];
  gaps: ComparisonInsight[];
  quickestOvertake: OvertakeAction[];
}

export type CompareUrlsOptions = AuditUrlOptions;

function sideForDelta(delta: number, threshold = 0.5): ComparisonSide {
  if (delta >= threshold) return "you";
  if (delta <= -threshold) return "competitor";
  return "tie";
}

export function extractIntelligenceHighlights(
  intelligence: AuditIntelligence,
): IntelligenceHighlights {
  const { aiEcosystem: ai, seo2027: seo, readinessSummary: rs } = intelligence;
  return {
    readinessScore: rs.score,
    readinessBadge: rs.badge,
    readinessLabel: rs.label,
    aiSearchAllowed: ai.summary.searchAllowed,
    aiSearchTotal: ai.summary.searchTotal,
    aiAgentsAllowed: ai.summary.agentAllowed,
    aiAgentsTotal: ai.summary.agentTotal,
    aiTrainingAllowed: ai.summary.trainingAllowed,
    aiTrainingBlocked: ai.summary.trainingBlocked,
    aiTrainingTotal: ai.summary.trainingTotal,
    policyProfile: ai.summary.policyProfile,
    llmsTxtPresent: ai.llmsTxt.present,
    llmsTxtStatus: ai.llmsTxt.status,
    llmsTxtScore: ai.llmsTxt.score,
    llmsTxtGrade: ai.llmsTxt.grade,
    llmsFullTxtPresent: ai.llmsTxt.llmsFullTxtPresent,
    schemaTypes: seo.entityGraph.schemaTypes,
    hasIdCrossLinking: seo.entityGraph.hasIdCrossLinking,
    hasAuthoritativeSameAs: seo.entityGraph.hasAuthoritativeSameAs,
    authorPresent: seo.entityGraph.author.present,
    freshnessStatus: seo.entityGraph.freshness.status,
    eeatScore: seo.entityGraph.eeatScore,
    hreflangStatus: seo.hreflang.status,
    hreflangCount: seo.hreflang.entries.length,
    isBilingualEnCjk: seo.hreflang.bilingualCoverage.isBilingualEnCjk,
    cwvReadinessScore: seo.cwvReadiness.readinessScore,
    renderBlockingHeadScripts: seo.cwvReadiness.renderBlockingHeadScripts,
    imagesMissingDimensions: seo.cwvReadiness.imagesMissingDimensions,
    citationSignalScore: seo.citationSignals.citabilitySignalScore,
    faqPatternCount: seo.citationSignals.faqPatternCount,
    serpTitleStatus: seo.serpSocial.serp.titleStatus,
    ogComplete: seo.serpSocial.openGraph.complete,
  };
}

function summarizeReport(report: AuditReport): ComparedSiteSummary {
  const dimensions = {} as Record<GeoDimensionId, number>;
  for (const id of GEO_DIMENSION_IDS) {
    dimensions[id] = roundOne(report.geo.dimensions[id]?.score ?? 0);
  }
  const highlights = extractIntelligenceHighlights(report.intelligence);
  return {
    url: report.url,
    finalUrl: report.finalUrl,
    host: report.host,
    auditedAt: report.auditedAt,
    overallScore: report.overallScore,
    overallGrade: report.overallGrade,
    geoScore: report.geo.score,
    geoGrade: report.geo.grade,
    seoScore: report.seo.score,
    seoGrade: report.seo.grade,
    readinessScore: highlights.readinessScore,
    dimensions,
    purpose: report.geo.purpose.type,
    highlights,
    report,
  };
}

function buildMatrix(
  y: IntelligenceHighlights,
  c: IntelligenceHighlights,
): ComparisonMatrixRow[] {
  const statusByRatio = (num: number, den: number): "pass" | "warn" | "fail" => {
    if (den === 0) return "warn";
    if (num === den) return "pass";
    return num === 0 ? "fail" : "warn";
  };

  const llmsRank = (h: IntelligenceHighlights) =>
    h.llmsTxtStatus === "valid"
      ? 100 + h.llmsTxtScore + (h.llmsFullTxtPresent ? 10 : 0)
      : h.llmsTxtStatus === "partial"
        ? 50 + h.llmsTxtScore
        : h.llmsTxtStatus === "invalid_html"
          ? 10
          : 0;

  const llmsLabel = (h: IntelligenceHighlights) =>
    h.llmsTxtStatus === "valid"
      ? `Grade ${h.llmsTxtGrade} (${h.llmsTxtScore}/100)${h.llmsFullTxtPresent ? " + full" : ""}`
      : h.llmsTxtStatus === "partial"
        ? `Partial (${h.llmsTxtScore}/100)`
        : h.llmsTxtStatus === "invalid_html"
          ? "HTML fallback"
          : "Missing";

  const llmsStatus = (h: IntelligenceHighlights): "pass" | "warn" | "fail" =>
    h.llmsTxtStatus === "valid"
      ? "pass"
      : h.llmsTxtStatus === "partial"
        ? "warn"
        : "fail";

  const schemaRank = (h: IntelligenceHighlights) =>
    h.schemaTypes.length * 10 + (h.hasIdCrossLinking ? 35 : 0);

  const schemaLabel = (h: IntelligenceHighlights) =>
    h.schemaTypes.length > 0
      ? `${h.schemaTypes.slice(0, 3).join(", ")}${h.hasIdCrossLinking ? " (@id linked)" : ""}`
      : "No JSON-LD";

  const hreflangRank = (h: IntelligenceHighlights) =>
    h.hreflangStatus === "complete"
      ? 3 + (h.isBilingualEnCjk ? 1 : 0)
      : h.hreflangStatus === "partial"
        ? 2
        : h.hreflangStatus === "issues"
          ? 1
          : 0;

  const hreflangLabel = (h: IntelligenceHighlights) =>
    h.hreflangStatus === "complete"
      ? `Complete (${h.hreflangCount} tags${h.isBilingualEnCjk ? " · EN/CJK" : ""})`
      : h.hreflangStatus === "partial"
        ? `Partial (${h.hreflangCount} tags)`
        : h.hreflangStatus === "issues"
          ? `Issues (${h.hreflangCount} tags)`
          : "Missing";

  const policyLabel: Record<AiPolicyProfile, string> = {
    search_only: "Tiered (Search open, training governed)",
    open: "Open to all",
    restricted: "Partially restricted",
    blocked_all: "All blocked",
  };
  const policyRank: Record<AiPolicyProfile, number> = {
    search_only: 3,
    open: 3,
    restricted: 1,
    blocked_all: 0,
  };

  return [
    {
      id: "ai-search-crawlers",
      category: "crawlers",
      label: "AI Search & Citation Bots (5)",
      yourValue: `${y.aiSearchAllowed}/${y.aiSearchTotal} allowed`,
      competitorValue: `${c.aiSearchAllowed}/${c.aiSearchTotal} allowed`,
      yourStatus: statusByRatio(y.aiSearchAllowed, y.aiSearchTotal),
      competitorStatus: statusByRatio(c.aiSearchAllowed, c.aiSearchTotal),
      advantage: sideForDelta(y.aiSearchAllowed - c.aiSearchAllowed, 1),
    },
    {
      id: "ai-user-agents",
      category: "crawlers",
      label: "Live AI User Agents (4)",
      yourValue: `${y.aiAgentsAllowed}/${y.aiAgentsTotal} allowed`,
      competitorValue: `${c.aiAgentsAllowed}/${c.aiAgentsTotal} allowed`,
      yourStatus: statusByRatio(y.aiAgentsAllowed, y.aiAgentsTotal),
      competitorStatus: statusByRatio(c.aiAgentsAllowed, c.aiAgentsTotal),
      advantage: sideForDelta(y.aiAgentsAllowed - c.aiAgentsAllowed, 1),
    },
    {
      id: "ai-policy-profile",
      category: "crawlers",
      label: "2027 AI Policy Profile",
      yourValue: policyLabel[y.policyProfile],
      competitorValue: policyLabel[c.policyProfile],
      yourStatus:
        y.policyProfile === "blocked_all"
          ? "fail"
          : y.policyProfile === "restricted"
            ? "warn"
            : "pass",
      competitorStatus:
        c.policyProfile === "blocked_all"
          ? "fail"
          : c.policyProfile === "restricted"
            ? "warn"
            : "pass",
      advantage: sideForDelta(
        policyRank[y.policyProfile] - policyRank[c.policyProfile],
        1,
      ),
    },
    {
      id: "llms-txt",
      category: "llms",
      label: "llms.txt Discovery Manifest",
      yourValue: llmsLabel(y),
      competitorValue: llmsLabel(c),
      yourStatus: llmsStatus(y),
      competitorStatus: llmsStatus(c),
      advantage: sideForDelta(llmsRank(y) - llmsRank(c), 10),
    },
    {
      id: "schema-graph",
      category: "schema",
      label: "JSON-LD Schema & @id Graph",
      yourValue: schemaLabel(y),
      competitorValue: schemaLabel(c),
      yourStatus: y.hasIdCrossLinking
        ? "pass"
        : y.schemaTypes.length > 0
          ? "warn"
          : "fail",
      competitorStatus: c.hasIdCrossLinking
        ? "pass"
        : c.schemaTypes.length > 0
          ? "warn"
          : "fail",
      advantage: sideForDelta(schemaRank(y) - schemaRank(c), 10),
    },
    {
      id: "entity-eeat",
      category: "entity",
      label: "Entity Authority & E-E-A-T",
      yourValue: `${y.eeatScore}/100${y.hasAuthoritativeSameAs ? " · sameAs verified" : ""}`,
      competitorValue: `${c.eeatScore}/100${c.hasAuthoritativeSameAs ? " · sameAs verified" : ""}`,
      yourStatus: y.eeatScore >= 70 ? "pass" : y.eeatScore >= 40 ? "warn" : "fail",
      competitorStatus:
        c.eeatScore >= 70 ? "pass" : c.eeatScore >= 40 ? "warn" : "fail",
      advantage: sideForDelta(y.eeatScore - c.eeatScore, 5),
    },
    {
      id: "hreflang-bilingual",
      category: "seo",
      label: "International / Bilingual hreflang",
      yourValue: hreflangLabel(y),
      competitorValue: hreflangLabel(c),
      yourStatus:
        y.hreflangStatus === "complete"
          ? "pass"
          : y.hreflangStatus === "missing"
            ? "neutral"
            : "warn",
      competitorStatus:
        c.hreflangStatus === "complete"
          ? "pass"
          : c.hreflangStatus === "missing"
            ? "neutral"
            : "warn",
      advantage: sideForDelta(hreflangRank(y) - hreflangRank(c), 1),
    },
    {
      id: "cwv-readiness",
      category: "seo",
      label: "CWV & Security Readiness",
      yourValue: `${y.cwvReadinessScore}/100`,
      competitorValue: `${c.cwvReadinessScore}/100`,
      yourStatus:
        y.cwvReadinessScore >= 80
          ? "pass"
          : y.cwvReadinessScore >= 55
            ? "warn"
            : "fail",
      competitorStatus:
        c.cwvReadinessScore >= 80
          ? "pass"
          : c.cwvReadinessScore >= 55
            ? "warn"
            : "fail",
      advantage: sideForDelta(y.cwvReadinessScore - c.cwvReadinessScore, 5),
    },
    {
      id: "citation-signals",
      category: "entity",
      label: "Citation-Ready Content Signals",
      yourValue: `${y.citationSignalScore}/100 (${y.faqPatternCount} FAQs)`,
      competitorValue: `${c.citationSignalScore}/100 (${c.faqPatternCount} FAQs)`,
      yourStatus:
        y.citationSignalScore >= 70
          ? "pass"
          : y.citationSignalScore >= 40
            ? "warn"
            : "fail",
      competitorStatus:
        c.citationSignalScore >= 70
          ? "pass"
          : c.citationSignalScore >= 40
            ? "warn"
            : "fail",
      advantage: sideForDelta(y.citationSignalScore - c.citationSignalScore, 5),
    },
  ];
}

function buildWinsAndGaps(
  your: ComparedSiteSummary,
  competitor: ComparedSiteSummary,
  deltas: DimensionDelta[],
  matrix: ComparisonMatrixRow[],
): { wins: ComparisonInsight[]; gaps: ComparisonInsight[] } {
  const wins: ComparisonInsight[] = [];
  const gaps: ComparisonInsight[] = [];

  for (const d of deltas) {
    if (d.delta >= 3) {
      wins.push({
        id: `dim-win-${d.dimension}`,
        area: d.dimension,
        title: `${d.label} ahead by +${d.delta.toFixed(1)} pts`,
        detail: `Your page scores ${d.yourScore.toFixed(1)} vs competitor's ${d.competitorScore.toFixed(1)}.`,
        impactDelta: d.delta,
      });
    } else if (d.delta <= -3) {
      const gap = Math.abs(d.delta);
      gaps.push({
        id: `dim-gap-${d.dimension}`,
        area: d.dimension,
        title: `${d.label} trails by -${gap.toFixed(1)} pts`,
        detail: `Your page scores ${d.yourScore.toFixed(1)} vs competitor's ${d.competitorScore.toFixed(1)}.`,
        impactDelta: gap,
      });
    }
  }

  const seoDelta = roundOne(your.seoScore - competitor.seoScore);
  if (seoDelta >= 3) {
    wins.push({
      id: "seo-overall-win",
      area: "seo",
      title: `Technical SEO ahead by +${seoDelta.toFixed(1)} pts`,
      detail: `Your SEO is ${your.seoScore.toFixed(1)} (Grade ${your.seoGrade}) vs ${competitor.seoScore.toFixed(1)} (Grade ${competitor.seoGrade}).`,
      impactDelta: seoDelta,
    });
  } else if (seoDelta <= -3) {
    const gap = Math.abs(seoDelta);
    gaps.push({
      id: "seo-overall-gap",
      area: "seo",
      title: `Technical SEO trails by -${gap.toFixed(1)} pts`,
      detail: `Your SEO is ${your.seoScore.toFixed(1)} (Grade ${your.seoGrade}) vs ${competitor.seoScore.toFixed(1)} (Grade ${competitor.seoGrade}).`,
      impactDelta: gap,
    });
  }

  for (const row of matrix) {
    if (row.advantage === "you") {
      wins.push({
        id: `matrix-win-${row.id}`,
        area: row.category,
        title: `Stronger ${row.label}`,
        detail: `Yours: ${row.yourValue} vs Competitor: ${row.competitorValue}.`,
        impactDelta:
          row.category === "crawlers" ? 18 : row.category === "schema" ? 14 : 10,
      });
    } else if (row.advantage === "competitor") {
      gaps.push({
        id: `matrix-gap-${row.id}`,
        area: row.category,
        title: `Competitor leads on ${row.label}`,
        detail: `Yours: ${row.yourValue} vs Competitor: ${row.competitorValue}.`,
        impactDelta:
          row.category === "crawlers" ? 18 : row.category === "schema" ? 14 : 10,
      });
    }
  }

  wins.sort((a, b) => b.impactDelta - a.impactDelta);
  gaps.sort((a, b) => b.impactDelta - a.impactDelta);
  return { wins: wins.slice(0, 6), gaps: gaps.slice(0, 6) };
}

interface ActionCandidate {
  id: string;
  priority: AuditPriority;
  effort: AuditEffort;
  estimatedGain: number;
  score: number;
  dimension: GeoDimensionId | "seo" | "ai-ecosystem";
  title: string;
  why: string;
  fixKitArtifact?: "llms-txt" | "robots-txt" | "json-ld" | "meta-head";
}

function buildQuickestOvertake(
  your: ComparedSiteSummary,
  competitor: ComparedSiteSummary,
  deltas: DimensionDelta[],
): OvertakeAction[] {
  const candidates: ActionCandidate[] = [];
  const y = your.highlights;
  const c = competitor.highlights;

  const push = (item: Omit<ActionCandidate, "score">) => {
    const effortDivisor =
      item.effort === "low" ? 1 : item.effort === "medium" ? 1.6 : 2.5;
    candidates.push({ ...item, score: item.estimatedGain / effortDivisor });
  };

  if (y.aiSearchAllowed < y.aiSearchTotal) {
    const blocked = y.aiSearchTotal - y.aiSearchAllowed;
    push({
      id: "unblock-ai-search-bots",
      priority: "P1",
      effort: "low",
      estimatedGain: Math.min(25, blocked * 6 + 8),
      dimension: "crawlability",
      title: "Unblock AI Search & Live Agent bots in robots.txt",
      why: `You block ${blocked} AI search crawler(s) while competitor allows ${c.aiSearchAllowed}/${c.aiSearchTotal}. Deploy the search_only robots.txt preset immediately.`,
      fixKitArtifact: "robots-txt",
    });
  }

  if (y.llmsTxtStatus !== "valid") {
    const compHasIt = c.llmsTxtStatus === "valid";
    push({
      id: "deploy-llms-txt",
      priority: compHasIt ? "P1" : "P2",
      effort: "low",
      estimatedGain: compHasIt ? 14 : 9,
      dimension: "ai-ecosystem",
      title: "Publish a structured /llms.txt manifest at root",
      why: compHasIt
        ? `Competitor ships a Grade ${c.llmsTxtGrade} /llms.txt. Deploy the generated Fix Kit starter to match and surpass them.`
        : "Ship a clean /llms.txt ahead of your competitor to give AI agents a direct map of your key pages.",
      fixKitArtifact: "llms-txt",
    });
  }

  if (
    !y.hasIdCrossLinking ||
    y.schemaTypes.length === 0 ||
    c.eeatScore - y.eeatScore >= 10
  ) {
    const gain = Math.max(
      8,
      Math.min(20, Math.round((c.eeatScore - y.eeatScore) * 0.4 + 8)),
    );
    push({
      id: "deploy-jsonld-graph",
      priority: gain >= 14 ? "P1" : "P2",
      effort: "low",
      estimatedGain: gain,
      dimension: "entity",
      title: "Deploy linked JSON-LD @graph & authoritative sameAs profiles",
      why: `Your entity E-E-A-T score is ${y.eeatScore}/100 vs competitor's ${c.eeatScore}/100. Paste the Fix Kit @graph JSON-LD snippet into <head>.`,
      fixKitArtifact: "json-ld",
    });
  }

  if (!y.ogComplete || y.serpTitleStatus !== "optimal" || y.hreflangStatus !== "complete") {
    const seoGap = Math.max(0, competitor.seoScore - your.seoScore);
    push({
      id: "patch-meta-hreflang",
      priority: seoGap >= 10 ? "P1" : "P2",
      effort: "low",
      estimatedGain: Math.max(6, Math.min(16, Math.round(seoGap * 0.5 + 6))),
      dimension: "seo",
      title: "Patch <head> SEO metadata, Open Graph & bilingual hreflang",
      why: "Applying the Fix Kit <head> patch fixes title/description display widths, canonicals, social cards, and hreflang in one deploy.",
      fixKitArtifact: "meta-head",
    });
  }

  const citabilityDelta = deltas.find((d) => d.dimension === "citability");
  if (citabilityDelta && (citabilityDelta.delta < 0 || your.dimensions.citability < 80)) {
    const gap = Math.max(
      8,
      Math.round(Math.abs(Math.min(0, citabilityDelta.delta)) * 0.6 + 6),
    );
    push({
      id: "add-citability-blocks",
      priority: gap >= 12 ? "P1" : "P2",
      effort: "medium",
      estimatedGain: Math.min(22, gap),
      dimension: "citability",
      title: "Add direct-answer leads, comparison tables & factual FAQs",
      why: `Your citability score is ${your.dimensions.citability.toFixed(1)} vs competitor's ${competitor.dimensions.citability.toFixed(1)}. Concrete metrics and Q&A blocks lift verbatim LLM citations.`,
    });
  }

  const readabilityDelta = deltas.find((d) => d.dimension === "readability");
  if (readabilityDelta && (readabilityDelta.delta < -5 || your.dimensions.readability < 75)) {
    push({
      id: "ssr-main-content",
      priority: "P1",
      effort: "high",
      estimatedGain: Math.min(
        28,
        Math.round(Math.max(12, Math.abs(readabilityDelta.delta))),
      ),
      dimension: "readability",
      title: "Server-render core copy in initial HTML without JS execution",
      why: `No-JS readability is ${your.dimensions.readability.toFixed(1)} vs competitor's ${competitor.dimensions.readability.toFixed(1)}. Pre-rendering guarantees AI crawlers see primary facts.`,
    });
  }

  const structureDelta = deltas.find((d) => d.dimension === "structure");
  if (structureDelta && (structureDelta.delta < 0 || your.dimensions.structure < 80)) {
    push({
      id: "sharpen-heading-hierarchy",
      priority: "P2",
      effort: "medium",
      estimatedGain: Math.max(
        7,
        Math.min(18, Math.round(Math.abs(Math.min(0, structureDelta.delta)) * 0.6 + 6)),
      ),
      dimension: "structure",
      title: "Tighten H1-H3 heading hierarchy and section depth",
      why: `Content structure is ${your.dimensions.structure.toFixed(1)} vs competitor's ${competitor.dimensions.structure.toFixed(1)}. Clear topic headings improve passage retrieval.`,
    });
  }

  if (candidates.length < 3) {
    push({
      id: "maintain-freshness-monitoring",
      priority: "P3",
      effort: "low",
      estimatedGain: 4,
      dimension: "entity",
      title: "Keep dateModified fresh and expand verifiable benchmarks",
      why: "Your technical baseline is strong; refreshing concrete benchmarks and dateModified timestamps defends your citation lead.",
    });
  }

  return candidates
    .sort((a, b) => b.score - a.score || b.estimatedGain - a.estimatedGain)
    .slice(0, 3)
    .map((item, idx) => ({
      rank: (idx + 1) as 1 | 2 | 3,
      id: item.id,
      priority: item.priority,
      effort: item.effort,
      estimatedGain: item.estimatedGain,
      dimension: item.dimension,
      title: item.title,
      why: item.why,
      ...(item.fixKitArtifact ? { fixKitArtifact: item.fixKitArtifact } : {}),
    }));
}

/** Pure deterministic head-to-head GEO/SEO/2027 battlecard builder from two AuditReports. */
export function compareAuditReports(
  yourReport: AuditReport,
  competitorReport: AuditReport,
  now: Date = new Date(),
): ComparisonReport {
  const your = summarizeReport(yourReport);
  const competitor = summarizeReport(competitorReport);

  const geoDelta = roundOne(your.geoScore - competitor.geoScore);
  const seoDelta = roundOne(your.seoScore - competitor.seoScore);
  const readinessDelta = roundOne(your.readinessScore - competitor.readinessScore);
  const combinedDelta = roundOne((geoDelta + seoDelta) / 2);

  const dimensionDeltas: DimensionDelta[] = GEO_DIMENSION_IDS.map((dimension) => {
    const yourScore = your.dimensions[dimension];
    const competitorScore = competitor.dimensions[dimension];
    const delta = roundOne(yourScore - competitorScore);
    return {
      dimension,
      label: GEO_DIMENSION_LABELS[dimension],
      yourScore,
      competitorScore,
      delta,
      winner: sideForDelta(delta),
    };
  });

  const matrix = buildMatrix(your.highlights, competitor.highlights);
  const { wins, gaps } = buildWinsAndGaps(
    your,
    competitor,
    dimensionDeltas,
    matrix,
  );
  const quickestOvertake = buildQuickestOvertake(your, competitor, dimensionDeltas);

  return {
    comparedAt: now.toISOString(),
    analysis: "deterministic",
    tokenUsage: 0,
    winner: {
      overall: sideForDelta(combinedDelta),
      geo: sideForDelta(geoDelta),
      seo: sideForDelta(seoDelta),
      readiness: sideForDelta(readinessDelta, 1),
      geoDelta,
      seoDelta,
      readinessDelta,
    },
    your,
    competitor,
    dimensionDeltas,
    matrix,
    wins,
    gaps,
    quickestOvertake,
  };
}

/**
 * Audits two public URLs in parallel and builds a deterministic head-to-head
 * GEO/SEO/2027 battlecard with 5-dimension deltas, matrix, wins/gaps, and top 3 overtake actions.
 */
export async function compareUrls(
  yourUrl: string | URL,
  competitorUrl: string | URL,
  options: CompareUrlsOptions = {},
): Promise<ComparisonReport> {
  const yourValid = assertPublicUrl(yourUrl);
  const compValid = assertPublicUrl(competitorUrl);

  const [yourReport, compReport] = await Promise.all([
    auditUrl(yourValid, options),
    auditUrl(compValid, options),
  ]);

  return compareAuditReports(yourReport, compReport, options.now);
}
