// Universal @citedock/core entrypoint — 100% compatible with Node.js 22 & Cloudflare Workers.
// Zero `node:*` built-in imports.

export {
  GEO_DIMENSION_IDS,
  GEO_DIMENSION_LABELS,
  PURPOSE_LABELS,
  PURPOSE_OPTIONS,
  STRICT_GRADES,
  clampScore,
  gradeForScore,
  roundOne,
  type AuditEffort,
  type AuditFinding,
  type AuditFix,
  type AuditGrade,
  type AuditPriority,
  type AuditSeverity,
  type FetchLike,
  type FetchRequestInit,
  type GeoDimensionId,
  type GeoDimensionScore,
  type GeoSignalScore,
  type PagePurposeId,
  type RequestedPurpose,
  type ScoreCap,
  type SecurityHeadersRaw,
  type SiteFetch,
} from "./types.js";

export {
  SsrfBlockedError,
  assertPublicUrl,
  isBlockedHost,
  isIPv4,
  isIPv6,
  normalizeUrl,
  parseIPv4,
  parseIPv6,
  validatePublicUrl,
} from "./url.js";

export {
  cjkRatio,
  collapseWhitespace,
  concatUint8Arrays,
  normalizeWidth,
  textUnits,
  truncateClean,
  utf8ByteLength,
  type TextUnits,
} from "./text.js";

export {
  isExplicitlyHidden,
  parseHtml,
  type Heading,
  type ParsedPage,
} from "./html.js";

export {
  CORE_SEARCH_CRAWLERS,
  crawlerBlocked,
  parseRobots,
  type RobotsResult,
} from "./robots.js";

export {
  DEFAULT_FETCH_TIMEOUT_MS,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_USER_AGENT,
  MAX_BODY_BYTES,
  emptySiteFetch,
  extractSecurityHeaders,
  fetchSiteBundle,
  looksLikeHtmlContent,
  probeLlmsFullTxt,
  readBoundedText,
  safeFetch,
  type FetchSiteOptions,
  type SafeFetchOptions,
  type SafeFetchResult,
} from "./fetch.js";

export {
  AI_ECOSYSTEM_BOTS,
  analyzeAiEcosystem,
  analyzeRobotsMatrix,
  evaluateAiBotRobots,
  lintLlmsTxt,
  parseContentSignals,
  type AiBotAccessStatus,
  type AiBotCategory,
  type AiBotDefinition,
  type AiCrawlerEntry,
  type AiEcosystemInput,
  type AiEcosystemReport,
  type AiPolicyProfile,
  type ContentSignalValue,
  type ContentSignalsAudit,
  type LlmsTxtAudit,
  type LlmsTxtGrade,
  type LlmsTxtStatus,
} from "./ai-ecosystem.js";

export {
  analyzeSeo2027,
  auditCwvReadiness,
  auditEntityGraph,
  auditHreflang,
  displayWidth,
  extractCitationSignals,
  extractSerpSocialPreview,
  isValidBcp47,
  type CitationFaqItem,
  type CitationReadySignals,
  type CwvTechReadinessAudit,
  type EntityGraphAudit,
  type HreflangAudit,
  type HreflangEntry,
  type SameAsPlatform,
  type Seo2027Input,
  type Seo2027Report,
  type SerpFieldStatus,
  type SerpSocialPreview,
} from "./seo-2027.js";

export {
  assessContent,
  contentCaps,
  genericLabel,
  hasConcreteDetail,
  normalizeContent,
  overlapRatio,
  readinessCap,
  topicTokens,
  type ContentCapRule,
  type ContentQualityAssessment,
} from "./content-quality.js";

export {
  PAGE_PURPOSE_VERSION,
  assessPagePurpose,
  isRequestedPurpose,
  purposeCap,
  type PagePurposeAssessment,
  type PagePurposeCriterion,
} from "./purpose.js";

export { buildAuditContext, type AuditContext } from "./context.js";

export {
  GEO_DIMENSION_WEIGHTS,
  GEO_RULES_VERSION,
  MIN_READABLE_UNITS,
  hasAnalyzableContent,
  scoreGeo,
  type GeoReport,
} from "./geo.js";

export {
  SEO_RULES_VERSION,
  scoreSeo,
  type SeoCategoryId,
  type SeoCategoryScore,
  type SeoCheck,
  type SeoReport,
  type SeoStatus,
} from "./seo.js";

export {
  INTELLIGENCE_VERSION,
  buildIntelligence,
  type AuditIntelligence,
  type HighlightCategory,
  type Readiness2027Summary,
  type ReadinessBadge,
  type ReadinessHighlight,
} from "./intelligence.js";

export {
  AI_SEARCH_BOTS,
  AI_TRAINING_BOTS,
  AI_USER_AGENT_BOTS,
  buildFixKit,
  escapeHtml,
  safeJsonLdStringify,
  type FixKit,
  type FixKitArtifact,
  type FixKitLanguage,
  type RobotsFixKitArtifact,
  type RobotsPolicyPreset,
  type RobotsPresetArtifact,
} from "./fix-kit.js";

export {
  AUDIT_REPORT_VERSION,
  auditFromFetch,
  auditUrl,
  type AuditReport,
  type AuditUrlOptions,
} from "./audit.js";

export {
  compareAuditReports,
  compareUrls,
  extractIntelligenceHighlights,
  type CompareUrlsOptions,
  type ComparedSiteSummary,
  type ComparisonInsight,
  type ComparisonMatrixRow,
  type ComparisonReport,
  type ComparisonSide,
  type DimensionDelta,
  type IntelligenceHighlights,
  type OvertakeAction,
} from "./compare.js";

export {
  SITE_AUDIT_DEFAULT_CONCURRENCY,
  SITE_AUDIT_DEFAULT_PAGES,
  SITE_AUDIT_MAX_PAGES,
  SITE_AUDIT_MIN_PAGES,
  analyzeSiteIssues,
  auditSite,
  canonicalUrlKey,
  clampMaxPages,
  discoverPageLinks,
  parseSitemapXml,
  selectCrawlUrls,
  type AuditSiteOptions,
  type CrawledPageDetail,
  type SiteAuditAction,
  type SiteAuditCrossPageIssue,
  type SiteAuditIssueId,
  type SiteAuditPageCard,
  type SiteAuditReport,
} from "./site-audit.js";

export {
  PSI_API_ENDPOINT,
  PSI_CACHE_TTL_MS,
  PSI_DEFAULT_TIMEOUT_MS,
  PsiUrlBlockedError,
  clearPsiCache,
  fetchPageSpeedCwv,
  parsePsiPayload,
  type CruxOverallCategory,
  type CwvMetricRating,
  type FetchPageSpeedOptions,
  type PageSpeedCwvReport,
  type PsiFieldCrux,
  type PsiLabMetric,
  type PsiLabMetrics,
  type PsiOpportunity,
  type PsiStrategy,
} from "./psi.js";

export {
  RENDER_GAP_VERSION,
  analyzeStaticCsrSignals,
  analyzeStaticRenderGap,
  computeRenderGapReport,
  extractDomSnapshot,
  type DomSnapshot,
  type HeadingSnapshot,
  type HiddenFromAiDiff,
  type RenderGapMode,
  type RenderGapRecommendation,
  type RenderGapReport,
  type RenderGapRiskLevel,
  type StaticCsrSignals,
  type StaticRenderGapReport,
} from "./render-gap.js";
