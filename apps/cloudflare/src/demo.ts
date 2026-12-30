import { AI_ECOSYSTEM_BOTS } from "@citedock/core";
import { shiftIsoDate, type AnalyticsDataset } from "./analytics.js";
import type {
  AiCrawlerHitRow,
  PageAuditRecord,
  SearchMetricRow,
  SyncRunRecord,
} from "./types.js";

const DEMO_DOMAIN = "acme-docs.example.com";
const DEMO_SITE_URL = `https://${DEMO_DOMAIN}`;

interface DemoPageProfile {
  path: string;
  geoScore: number;
  geoGrade: "A" | "B" | "C" | "D";
  seoScore: number;
  seoGrade: "A" | "B" | "C" | "D";
  readinessScore: number;
  llmsTxtStatus: "valid" | "partial" | "missing";
  aiSearchAllowed: number;
  aiWeight: number;
  errorRate: number;
  queries: Array<{
    query: string;
    baseImpressions: number;
    basePosition: number;
    baseCtr: number;
    decayFactor?: number;
  }>;
}

const DEMO_PAGES: readonly DemoPageProfile[] = [
  {
    path: "/",
    geoScore: 86,
    geoGrade: "A",
    seoScore: 91,
    seoGrade: "A",
    readinessScore: 88,
    llmsTxtStatus: "valid",
    aiSearchAllowed: 5,
    aiWeight: 1.5,
    errorRate: 0.005,
    queries: [
      {
        query: "acme developer platform",
        baseImpressions: 340,
        basePosition: 2.1,
        baseCtr: 0.145,
      },
      {
        query: "self hosted search analytics",
        baseImpressions: 135,
        basePosition: 6.2,
        baseCtr: 0.022,
      },
    ],
  },
  {
    path: "/docs/getting-started",
    geoScore: 84,
    geoGrade: "A",
    seoScore: 88,
    seoGrade: "A",
    readinessScore: 85,
    llmsTxtStatus: "valid",
    aiSearchAllowed: 5,
    aiWeight: 1.3,
    errorRate: 0.008,
    queries: [
      {
        query: "cloudflare workers d1 setup",
        baseImpressions: 215,
        basePosition: 5.4,
        baseCtr: 0.026,
      },
      {
        query: "acme quickstart guide",
        baseImpressions: 165,
        basePosition: 2.8,
        baseCtr: 0.125,
      },
    ],
  },
  {
    path: "/docs/api-reference",
    geoScore: 61,
    geoGrade: "C",
    seoScore: 76,
    seoGrade: "B",
    readinessScore: 59,
    llmsTxtStatus: "partial",
    aiSearchAllowed: 5,
    aiWeight: 1.6,
    errorRate: 0.065,
    queries: [
      {
        query: "search analytics rest api",
        baseImpressions: 190,
        basePosition: 8.6,
        baseCtr: 0.019,
      },
      {
        query: "gsc web crypto jwt worker",
        baseImpressions: 110,
        basePosition: 4.9,
        baseCtr: 0.029,
      },
    ],
  },
  {
    path: "/docs/mcp-integration",
    geoScore: 90,
    geoGrade: "A",
    seoScore: 87,
    seoGrade: "A",
    readinessScore: 92,
    llmsTxtStatus: "valid",
    aiSearchAllowed: 5,
    aiWeight: 1.45,
    errorRate: 0.004,
    queries: [
      {
        query: "remote mcp server cloudflare",
        baseImpressions: 180,
        basePosition: 4.4,
        baseCtr: 0.031,
      },
      {
        query: "connect claude desktop mcp",
        baseImpressions: 145,
        basePosition: 7.3,
        baseCtr: 0.024,
      },
    ],
  },
  {
    path: "/pricing",
    geoScore: 54,
    geoGrade: "C",
    seoScore: 79,
    seoGrade: "B",
    readinessScore: 52,
    llmsTxtStatus: "missing",
    aiSearchAllowed: 4,
    aiWeight: 1.15,
    errorRate: 0.012,
    queries: [
      {
        query: "acme pricing tiers",
        baseImpressions: 155,
        basePosition: 3.1,
        baseCtr: 0.11,
      },
      {
        query: "self hosted search analytics",
        baseImpressions: 95,
        basePosition: 9.4,
        baseCtr: 0.018,
      },
    ],
  },
  {
    path: "/blog/2027-geo-benchmarks",
    geoScore: 67,
    geoGrade: "C",
    seoScore: 81,
    seoGrade: "B",
    readinessScore: 66,
    llmsTxtStatus: "valid",
    aiSearchAllowed: 5,
    aiWeight: 1.25,
    errorRate: 0.01,
    queries: [
      {
        query: "geo audit checklist 2027",
        baseImpressions: 240,
        basePosition: 6.1,
        baseCtr: 0.038,
        decayFactor: 0.62,
      },
      {
        query: "ai crawler robots txt matrix",
        baseImpressions: 170,
        basePosition: 7.8,
        baseCtr: 0.021,
        decayFactor: 0.68,
      },
    ],
  },
  {
    path: "/guides/llms-txt-spec",
    geoScore: 78,
    geoGrade: "B",
    seoScore: 84,
    seoGrade: "A",
    readinessScore: 81,
    llmsTxtStatus: "valid",
    aiSearchAllowed: 5,
    aiWeight: 1.35,
    errorRate: 0.006,
    queries: [
      {
        query: "llms txt format examples",
        baseImpressions: 260,
        basePosition: 5.8,
        baseCtr: 0.025,
        decayFactor: 0.72,
      },
      {
        query: "llms full txt best practices",
        baseImpressions: 130,
        basePosition: 10.2,
        baseCtr: 0.017,
      },
    ],
  },
  {
    path: "/compare/search-visibility",
    geoScore: 48,
    geoGrade: "D",
    seoScore: 69,
    seoGrade: "C",
    readinessScore: 44,
    llmsTxtStatus: "missing",
    aiSearchAllowed: 3,
    aiWeight: 0.95,
    errorRate: 0.082,
    queries: [
      {
        query: "geo audit checklist 2027",
        baseImpressions: 115,
        basePosition: 11.4,
        baseCtr: 0.015,
      },
      {
        query: "gsc 16 month history backup",
        baseImpressions: 175,
        basePosition: 8.9,
        baseCtr: 0.018,
        decayFactor: 0.65,
      },
    ],
  },
];

const BOT_WEIGHTS: Record<string, number> = {
  "OAI-SearchBot": 16,
  "Claude-SearchBot": 11,
  PerplexityBot: 14,
  Googlebot: 24,
  Bingbot: 13,
  "ChatGPT-User": 10,
  "Claude-User": 7,
  "Perplexity-User": 8,
  "MistralAI-User": 4,
  GPTBot: 12,
  ClaudeBot: 9,
  "Google-Extended": 6,
  "Applebot-Extended": 5,
  "Meta-ExternalAgent": 7,
};

function deterministicWave(dayIndex: number, seed: number): number {
  const angle = (dayIndex * 0.45 + seed * 1.13) % (Math.PI * 2);
  return 0.86 + Math.sin(angle) * 0.14;
}

/**
 * Generates a realistic 56-day deterministic Demo Mode dataset (GSC + Bing + 14 AI Bots + 8 Page Audits)
 * so self-hosters and local evaluators experience the complete GEO Funnel & Insights in seconds.
 */
export function buildDemoDataset(now = new Date()): AnalyticsDataset {
  const referenceDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1),
  )
    .toISOString()
    .slice(0, 10);

  const searchMetrics: SearchMetricRow[] = [];
  const crawlerHits: AiCrawlerHitRow[] = [];

  for (let offset = 55; offset >= 0; offset -= 1) {
    const date = shiftIsoDate(referenceDate, -offset);
    const isRecent28 = offset < 28;

    for (let pIdx = 0; pIdx < DEMO_PAGES.length; pIdx += 1) {
      const page = DEMO_PAGES[pIdx]!;
      const pageUrl = `${DEMO_SITE_URL}${page.path}`;

      for (let qIdx = 0; qIdx < page.queries.length; qIdx += 1) {
        const q = page.queries[qIdx]!;
        const wave = deterministicWave(offset, pIdx * 7 + qIdx * 3 + 1);
        const decayMult = isRecent28 && q.decayFactor ? q.decayFactor : 1;

        const gscImpressions = Math.max(
          5,
          Math.round(q.baseImpressions * wave * (isRecent28 && q.decayFactor ? 0.84 : 1)),
        );
        const gscCtr = Math.max(0.005, Math.min(0.4, q.baseCtr * decayMult));
        const gscClicks = Math.max(0, Math.round(gscImpressions * gscCtr));
        const gscPos = Number(
          Math.max(
            1,
            q.basePosition + (isRecent28 && q.decayFactor ? 1.8 : 0) + (wave - 0.9) * 0.7,
          ).toFixed(2),
        );

        searchMetrics.push({
          property_id: 1,
          source: "gsc",
          date,
          page_url: pageUrl,
          query: q.query,
          clicks: gscClicks,
          impressions: gscImpressions,
          ctr: Number((gscClicks / gscImpressions).toFixed(4)),
          position: gscPos,
        });

        // Bing contributes ~18% complementary search volume
        if (qIdx === 0) {
          const bingImpressions = Math.max(3, Math.round(gscImpressions * 0.2));
          const bingClicks = Math.max(0, Math.round(gscClicks * 0.18));
          searchMetrics.push({
            property_id: 1,
            source: "bing",
            date,
            page_url: pageUrl,
            query: q.query,
            clicks: bingClicks,
            impressions: bingImpressions,
            ctr: Number((bingClicks / bingImpressions).toFixed(4)),
            position: Number(Math.max(1, gscPos - 0.4).toFixed(2)),
          });
        }
      }

      // Generate 30 days of 14-bot AI crawler hits
      if (offset < 30) {
        for (let bIdx = 0; bIdx < AI_ECOSYSTEM_BOTS.length; bIdx += 1) {
          const bot = AI_ECOSYSTEM_BOTS[bIdx]!;
          const baseWeight = BOT_WEIGHTS[bot.agent] ?? 5;
          const wave = deterministicWave(offset, pIdx * 11 + bIdx * 5 + 2);
          const requests = Math.max(
            1,
            Math.round(baseWeight * page.aiWeight * wave * 0.45),
          );
          const errors = Math.round(requests * page.errorRate);
          const ok2xx = Math.max(0, requests - errors);

          crawlerHits.push({
            property_id: 1,
            date,
            page_url: pageUrl,
            bot_name: bot.agent,
            bot_category: bot.category,
            requests,
            status_2xx: ok2xx,
            status_4xx_5xx: errors,
          });
        }
      }
    }
  }

  const auditedAt = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 3, 12, 0),
  ).toISOString();

  const latestAudits: PageAuditRecord[] = DEMO_PAGES.map((page, index) => ({
    id: index + 1,
    property_id: 1,
    page_url: `${DEMO_SITE_URL}${page.path}`,
    audited_at: auditedAt,
    geo_score: page.geoScore,
    geo_grade: page.geoGrade,
    seo_score: page.seoScore,
    seo_grade: page.seoGrade,
    readiness_score: page.readinessScore,
    llms_txt_status: page.llmsTxtStatus,
    ai_search_allowed: page.aiSearchAllowed,
    result_json: JSON.stringify({
      demo: true,
      url: `${DEMO_SITE_URL}${page.path}`,
      geoScore: page.geoScore,
      seoScore: page.seoScore,
      readinessScore: page.readinessScore,
      llmsTxtStatus: page.llmsTxtStatus,
    }),
  }));

  return {
    mode: "demo",
    domain: DEMO_DOMAIN,
    siteUrl: DEMO_SITE_URL,
    searchMetrics,
    crawlerHits,
    latestAudits,
    referenceDate,
  };
}

export function buildDemoSyncRuns(now = new Date()): SyncRunRecord[] {
  const baseMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    3,
    0,
    0,
  );
  return [
    {
      id: 4,
      property_id: 1,
      source: "audit",
      started_at: new Date(baseMs + 95_000).toISOString(),
      finished_at: new Date(baseMs + 108_000).toISOString(),
      status: "ok",
      rows_written: 8,
      error: null,
    },
    {
      id: 3,
      property_id: 1,
      source: "cf-bots",
      started_at: new Date(baseMs + 55_000).toISOString(),
      finished_at: new Date(baseMs + 64_000).toISOString(),
      status: "ok",
      rows_written: 112,
      error: null,
    },
    {
      id: 2,
      property_id: 1,
      source: "bing",
      started_at: new Date(baseMs + 30_000).toISOString(),
      finished_at: new Date(baseMs + 38_000).toISOString(),
      status: "ok",
      rows_written: 24,
      error: null,
    },
    {
      id: 1,
      property_id: 1,
      source: "gsc",
      started_at: new Date(baseMs).toISOString(),
      finished_at: new Date(baseMs + 22_000).toISOString(),
      status: "ok",
      rows_written: 64,
      error: null,
    },
  ];
}
