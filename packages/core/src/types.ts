export const GEO_DIMENSION_IDS = [
  "crawlability",
  "readability",
  "structure",
  "citability",
  "entity",
] as const;

export type GeoDimensionId = (typeof GEO_DIMENSION_IDS)[number];

export const GEO_DIMENSION_LABELS: Record<GeoDimensionId, string> = {
  crawlability: "Crawlability & AI Access",
  readability: "No-JS HTML Readability",
  structure: "Content Structure",
  citability: "Citability & Answer Material",
  entity: "Entity & Trust Signals",
};

export type AuditSeverity = "blocker" | "major" | "minor" | "info";
export type AuditGrade = "A" | "B" | "C" | "D";
export type AuditEffort = "low" | "medium" | "high";
export type AuditPriority = "P1" | "P2" | "P3";

export const PURPOSE_OPTIONS = [
  { value: "auto", label: "Auto-detect" },
  { value: "brand", label: "Brand / Company Homepage" },
  { value: "product", label: "Product / Service Page" },
  { value: "article", label: "Article / Guide" },
  { value: "tool", label: "Interactive Tool" },
] as const;

export type RequestedPurpose = (typeof PURPOSE_OPTIONS)[number]["value"];
export type PagePurposeId = Exclude<RequestedPurpose, "auto"> | "unknown";

export const PURPOSE_LABELS: Record<PagePurposeId, string> = {
  brand: "Brand / Company Homepage",
  product: "Product / Service Page",
  article: "Article / Guide",
  tool: "Interactive Tool",
  unknown: "General Web Page",
};

export interface FetchRequestInit {
  method?: string;
  headers?: Record<string, string>;
  redirect?: "follow" | "error" | "manual";
  signal?: AbortSignal;
}

export type FetchLike = (
  input: string | URL,
  init?: FetchRequestInit,
) => Promise<Response>;

export interface SecurityHeadersRaw {
  strictTransportSecurity: string | null;
  contentSecurityPolicy: string | null;
  xContentTypeOptions: string | null;
  xFrameOptions: string | null;
}

export interface SiteFetch {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  html: string | null;
  robotsText: string | null;
  robotsStatus: number | null;
  llmsTxt: string | null;
  llmsTxtStatus: number | null;
  llmsFullTxtPresent: boolean;
  sitemapPresent: boolean;
  sitemapXml?: string | null;
  xRobotsTag: string | null;
  securityHeaders: SecurityHeadersRaw;
  markdownHeaderSupported: boolean;
  redirectChain: string[];
  error: string | null;
}

export interface ScoreCap {
  code: string;
  maxScore: number;
  reason: string;
}

export interface AuditFinding {
  id: string;
  dimension: GeoDimensionId;
  signalCode: string;
  code: string;
  severity: AuditSeverity;
  title: string;
  detail: string;
  evidence: string[];
  pointsLost: number;
}

export interface AuditFix {
  id: string;
  dimension: GeoDimensionId;
  priority: AuditPriority;
  title: string;
  action: string;
  snippet: string | null;
  expectedLift: number;
  effort: AuditEffort;
  findingIds: string[];
}

export interface GeoDimensionScore {
  id: GeoDimensionId;
  label: string;
  score: number;
  weight: number;
  summary: string;
  findingIds: string[];
}

export interface GeoSignalScore {
  dimension: GeoDimensionId;
  code: string;
  score: number;
  weight: number;
  points: number;
  availablePoints: number;
  evidence: string[];
}

export const STRICT_GRADES = { A: 90, B: 75, C: 50 } as const;

export function gradeForScore(score: number): AuditGrade {
  if (score >= STRICT_GRADES.A) return "A";
  if (score >= STRICT_GRADES.B) return "B";
  if (score >= STRICT_GRADES.C) return "C";
  return "D";
}

export function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, value));
}
