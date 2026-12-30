import type {
  AiBotCategory,
  AuditGrade,
  FetchRequestInit,
  LlmsTxtStatus,
} from "@citedock/core";

export interface WorkerFetchInit extends FetchRequestInit {
  body?: string;
}

export type WorkerFetch = (
  input: string | URL,
  init?: WorkerFetchInit,
) => Promise<Response>;

export interface Env {
  DB?: D1Database;
  APP_URL?: string;
  DEMO_MODE?: string;
  AUTH_TOKEN?: string;
  DEFAULT_SITE_URL?: string;
  GSC_CLIENT_EMAIL?: string;
  GSC_PRIVATE_KEY?: string;
  GSC_SITE_URL?: string;
  BING_API_KEY?: string;
  BING_SITE_URL?: string;
  CF_API_TOKEN?: string;
  CF_ZONE_ID?: string;
  GOOGLE_PAGESPEED_API_KEY?: string;
}

export type DataMode = "demo" | "live";
export type SearchSource = "gsc" | "bing";
export type SyncSource = "gsc" | "bing" | "cf-bots" | "audit";
export type SyncStatus = "running" | "ok" | "error" | "skipped";

export interface PropertyRecord {
  id: number;
  domain: string;
  site_url: string;
  default_lang: string;
  created_at: string;
}

export interface SearchMetricRow {
  property_id: number;
  source: SearchSource;
  date: string;
  page_url: string;
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface AiCrawlerHitRow {
  property_id: number;
  date: string;
  page_url: string;
  bot_name: string;
  bot_category: AiBotCategory;
  requests: number;
  status_2xx: number;
  status_4xx_5xx: number;
}

export interface PageAuditRecord {
  id?: number;
  property_id: number;
  page_url: string;
  audited_at: string;
  geo_score: number;
  geo_grade: AuditGrade;
  seo_score: number;
  seo_grade: AuditGrade;
  readiness_score: number;
  llms_txt_status: LlmsTxtStatus;
  ai_search_allowed: number;
  result_json: string;
}

export interface SyncRunRecord {
  id: number;
  property_id: number;
  source: string;
  started_at: string;
  finished_at: string | null;
  status: SyncStatus;
  rows_written: number;
  error: string | null;
}

export interface GeoFunnelRow {
  pageUrl: string;
  path: string;
  aiHitsTotal: number;
  aiHitsSearch: number;
  aiHitsAgent: number;
  aiHitsTraining: number;
  aiErrorRate: number;
  topAiBot: string | null;
  geoScore: number | null;
  geoGrade: AuditGrade | null;
  seoScore: number | null;
  seoGrade: AuditGrade | null;
  readinessScore: number | null;
  llmsTxtStatus: LlmsTxtStatus | "unaudited";
  aiSearchAllowed: number | null;
  auditedAt: string | null;
  clicks: number;
  impressions: number;
  ctr: number;
  avgPosition: number;
  gscClicks: number;
  bingClicks: number;
  blindSpot: boolean;
  blindSpotReason: string | null;
}

export interface QuickWinRow {
  pageUrl: string;
  path: string;
  query: string;
  impressions: number;
  clicks: number;
  ctr: number;
  position: number;
  potentialClicks: number;
  recommendation: string;
}

export interface ContentDecayRow {
  pageUrl: string;
  path: string;
  recentClicks: number;
  priorClicks: number;
  clickDelta: number;
  dropPercent: number;
  recentPosition: number;
  priorPosition: number;
  geoScore: number | null;
  aiHits28d: number;
  recommendation: string;
}

export interface CannibalizationRow {
  query: string;
  totalImpressions: number;
  totalClicks: number;
  pageCount: number;
  pages: Array<{
    pageUrl: string;
    path: string;
    clicks: number;
    impressions: number;
    position: number;
    sharePercent: number;
  }>;
  recommendation: string;
}

export interface AiBlindSpotRow {
  pageUrl: string;
  path: string;
  aiHits: number;
  aiSearchHits: number;
  aiAgentHits: number;
  geoScore: number | null;
  seoScore: number | null;
  llmsTxtStatus: LlmsTxtStatus | "unaudited";
  aiSearchAllowed: number | null;
  clicks: number;
  severity: "high" | "medium";
  reasons: string[];
  recommendedAction: string;
}

export interface DailyTrendPoint {
  date: string;
  clicks: number;
  impressions: number;
  aiHits: number;
}

export interface BotActivityStat {
  botName: string;
  vendor: string;
  category: AiBotCategory;
  purpose: string;
  requests: number;
  status2xx: number;
  status4xx5xx: number;
  errorRate: number;
  uniquePages: number;
}

export interface AiCrawlerActivitySummary {
  mode: DataMode;
  demoMode: boolean;
  domain: string;
  days: number;
  totalRequests: number;
  byCategory: {
    search: number;
    agent: number;
    training: number;
  };
  status2xx: number;
  status4xx5xx: number;
  errorRate: number;
  bots: BotActivityStat[];
  topPages: Array<{
    pageUrl: string;
    path: string;
    requests: number;
    searchHits: number;
    agentHits: number;
    trainingHits: number;
    errorRate: number;
  }>;
  blindSpots: AiBlindSpotRow[];
}

export interface ConnectorConfigStatus {
  gsc: { configured: boolean; siteUrl: string | null };
  bing: { configured: boolean; siteUrl: string | null };
  cfBots: { configured: boolean; zoneId: string | null };
  pagespeed: { configured: boolean };
  d1: { bound: boolean; hasData: boolean };
}

export interface OverviewSummary {
  mode: DataMode;
  demoMode: boolean;
  domain: string;
  siteUrl: string;
  days: number;
  kpis: {
    clicks: number;
    impressions: number;
    ctr: number;
    avgPosition: number;
    gscClicks: number;
    bingClicks: number;
    aiHitsTotal: number;
    aiSearchHits: number;
    aiAgentHits: number;
    aiTrainingHits: number;
    auditedPages: number;
    avgGeoScore: number | null;
    avgSeoScore: number | null;
    avgReadinessScore: number | null;
    quickWinCount: number;
    decayCount: number;
    blindSpotCount: number;
    cannibalizationCount: number;
  };
  dailyTrend: DailyTrendPoint[];
  connectors: ConnectorConfigStatus;
}

export interface InsightsBundle {
  mode: DataMode;
  demoMode: boolean;
  domain: string;
  days: number;
  quickWins: QuickWinRow[];
  contentDecay: ContentDecayRow[];
  cannibalization: CannibalizationRow[];
  aiBlindSpots: AiBlindSpotRow[];
}
