import { AI_ECOSYSTEM_BOTS } from "@citedock/core";
import type {
  AiBlindSpotRow,
  AiCrawlerActivitySummary,
  AiCrawlerHitRow,
  BotActivityStat,
  CannibalizationRow,
  ConnectorConfigStatus,
  ContentDecayRow,
  DailyTrendPoint,
  DataMode,
  GeoFunnelRow,
  InsightsBundle,
  OverviewSummary,
  PageAuditRecord,
  QuickWinRow,
  SearchMetricRow,
} from "./types.js";

export interface AnalyticsDataset {
  mode: DataMode;
  domain: string;
  siteUrl: string;
  searchMetrics: SearchMetricRow[];
  crawlerHits: AiCrawlerHitRow[];
  latestAudits: PageAuditRecord[];
  referenceDate: string;
}

export function extractPath(pageUrl: string): string {
  try {
    const parsed = new URL(pageUrl);
    return `${parsed.pathname || "/"}${parsed.search}`;
  } catch {
    return pageUrl;
  }
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parsed = Date.parse(`${isoDate}T00:00:00.000Z`);
  const base = Number.isFinite(parsed) ? parsed : Date.now();
  return new Date(base + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundFour(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function filterByWindow<T extends { date: string }>(
  rows: readonly T[],
  referenceDate: string,
  days: number,
): T[] {
  const cutoff = shiftIsoDate(referenceDate, -(days - 1));
  return rows.filter((r) => r.date >= cutoff && r.date <= referenceDate);
}

export function computeGeoFunnel(
  dataset: AnalyticsDataset,
  options: { days?: number; limit?: number } = {},
): GeoFunnelRow[] {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const limit = Math.max(1, Math.min(options.limit ?? 50, 200));

  const searchWindow = filterByWindow(
    dataset.searchMetrics,
    dataset.referenceDate,
    days,
  );
  const crawlerWindow = filterByWindow(
    dataset.crawlerHits,
    dataset.referenceDate,
    days,
  );

  const auditsByPage = new Map<string, PageAuditRecord>();
  for (const audit of dataset.latestAudits) {
    const existing = auditsByPage.get(audit.page_url);
    if (!existing || audit.audited_at > existing.audited_at) {
      auditsByPage.set(audit.page_url, audit);
    }
  }

  const pageUrls = new Set<string>();
  for (const row of searchWindow) pageUrls.add(row.page_url);
  for (const row of crawlerWindow) pageUrls.add(row.page_url);
  for (const url of auditsByPage.keys()) pageUrls.add(url);

  const searchAgg = new Map<
    string,
    {
      clicks: number;
      impressions: number;
      gscClicks: number;
      bingClicks: number;
      posWeight: number;
      posImpressions: number;
    }
  >();

  for (const row of searchWindow) {
    const cur = searchAgg.get(row.page_url) ?? {
      clicks: 0,
      impressions: 0,
      gscClicks: 0,
      bingClicks: 0,
      posWeight: 0,
      posImpressions: 0,
    };
    cur.clicks += row.clicks;
    cur.impressions += row.impressions;
    if (row.source === "gsc") cur.gscClicks += row.clicks;
    if (row.source === "bing") cur.bingClicks += row.clicks;
    if (row.position > 0) {
      const weight = Math.max(1, row.impressions);
      cur.posWeight += row.position * weight;
      cur.posImpressions += weight;
    }
    searchAgg.set(row.page_url, cur);
  }

  const botAgg = new Map<
    string,
    {
      total: number;
      search: number;
      agent: number;
      training: number;
      errors: number;
      perBot: Map<string, number>;
    }
  >();

  for (const row of crawlerWindow) {
    const cur = botAgg.get(row.page_url) ?? {
      total: 0,
      search: 0,
      agent: 0,
      training: 0,
      errors: 0,
      perBot: new Map<string, number>(),
    };
    cur.total += row.requests;
    if (row.bot_category === "search") cur.search += row.requests;
    else if (row.bot_category === "agent") cur.agent += row.requests;
    else cur.training += row.requests;
    cur.errors += row.status_4xx_5xx;
    cur.perBot.set(
      row.bot_name,
      (cur.perBot.get(row.bot_name) ?? 0) + row.requests,
    );
    botAgg.set(row.page_url, cur);
  }

  const rows: GeoFunnelRow[] = [];

  for (const pageUrl of pageUrls) {
    const s = searchAgg.get(pageUrl);
    const b = botAgg.get(pageUrl);
    const audit = auditsByPage.get(pageUrl);

    let topAiBot: string | null = null;
    let topBotCount = 0;
    if (b) {
      for (const [botName, count] of b.perBot.entries()) {
        if (count > topBotCount) {
          topBotCount = count;
          topAiBot = botName;
        }
      }
    }

    const aiHitsTotal = b?.total ?? 0;
    const aiHitsSearch = b?.search ?? 0;
    const aiHitsAgent = b?.agent ?? 0;
    const aiHitsTraining = b?.training ?? 0;
    const aiErrorRate =
      aiHitsTotal > 0 ? roundFour((b?.errors ?? 0) / aiHitsTotal) : 0;

    const clicks = s?.clicks ?? 0;
    const impressions = s?.impressions ?? 0;
    const ctr = impressions > 0 ? roundFour(clicks / impressions) : 0;
    const avgPosition =
      s && s.posImpressions > 0 ? roundTwo(s.posWeight / s.posImpressions) : 0;

    const geoScore = audit ? audit.geo_score : null;
    const llmsTxtStatus = audit ? audit.llms_txt_status : "unaudited";
    const aiSearchAllowed = audit ? audit.ai_search_allowed : null;

    const blindReasons: string[] = [];
    if (aiHitsTotal >= 25) {
      if (geoScore === null) {
        blindReasons.push("High AI bot traffic without an on-page GEO audit");
      } else if (geoScore < 70) {
        blindReasons.push(`GEO score ${geoScore}/100 (< 70)`);
      }
      if (llmsTxtStatus === "missing" || llmsTxtStatus === "invalid_html") {
        blindReasons.push(`llms.txt ${llmsTxtStatus}`);
      }
      if (aiSearchAllowed !== null && aiSearchAllowed < 5) {
        blindReasons.push(`Only ${aiSearchAllowed}/5 AI search bots allowed`);
      }
      if (aiErrorRate >= 0.05) {
        blindReasons.push(
          `${Math.round(aiErrorRate * 100)}% 4xx/5xx responses to AI bots`,
        );
      }
    }

    rows.push({
      pageUrl,
      path: extractPath(pageUrl),
      aiHitsTotal,
      aiHitsSearch,
      aiHitsAgent,
      aiHitsTraining,
      aiErrorRate,
      topAiBot,
      geoScore,
      geoGrade: audit ? audit.geo_grade : null,
      seoScore: audit ? audit.seo_score : null,
      seoGrade: audit ? audit.seo_grade : null,
      readinessScore: audit ? audit.readiness_score : null,
      llmsTxtStatus,
      aiSearchAllowed,
      auditedAt: audit ? audit.audited_at : null,
      clicks,
      impressions,
      ctr,
      avgPosition,
      gscClicks: s?.gscClicks ?? 0,
      bingClicks: s?.bingClicks ?? 0,
      blindSpot: blindReasons.length > 0,
      blindSpotReason: blindReasons.length > 0 ? blindReasons.join(" · ") : null,
    });
  }

  return rows
    .sort(
      (a, b) =>
        b.aiHitsTotal + b.clicks * 2 - (a.aiHitsTotal + a.clicks * 2) ||
        b.impressions - a.impressions,
    )
    .slice(0, limit);
}

export function computeQuickWins(
  dataset: AnalyticsDataset,
  options: { days?: number; minImpressions?: number; limit?: number } = {},
): QuickWinRow[] {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const minImpressions = Math.max(10, options.minImpressions ?? 200);
  const limit = Math.max(1, Math.min(options.limit ?? 10, 50));

  const windowRows = filterByWindow(
    dataset.searchMetrics,
    dataset.referenceDate,
    days,
  ).filter((r) => r.query.trim().length > 0);

  const grouped = new Map<
    string,
    {
      pageUrl: string;
      query: string;
      clicks: number;
      impressions: number;
      posWeight: number;
    }
  >();

  for (const row of windowRows) {
    const key = `${row.page_url}|${row.query.toLowerCase()}`;
    const cur = grouped.get(key) ?? {
      pageUrl: row.page_url,
      query: row.query,
      clicks: 0,
      impressions: 0,
      posWeight: 0,
    };
    cur.clicks += row.clicks;
    cur.impressions += row.impressions;
    cur.posWeight += row.position * Math.max(1, row.impressions);
    grouped.set(key, cur);
  }

  const wins: QuickWinRow[] = [];
  for (const item of grouped.values()) {
    if (item.impressions < minImpressions) continue;
    const position = item.posWeight / Math.max(1, item.impressions);
    const ctr = item.clicks / item.impressions;
    if (position < 4 || position > 15) continue;
    if (ctr >= 0.05) continue;

    const targetCtr = position <= 7 ? 0.075 : 0.055;
    const potentialClicks = Math.max(
      1,
      Math.round(item.impressions * Math.max(0.01, targetCtr - ctr)),
    );

    wins.push({
      pageUrl: item.pageUrl,
      path: extractPath(item.pageUrl),
      query: item.query,
      impressions: item.impressions,
      clicks: item.clicks,
      ctr: roundFour(ctr),
      position: roundTwo(position),
      potentialClicks,
      recommendation:
        position <= 8
          ? `Rewrite <title> + meta description around "${item.query}" and add an answer-first lead paragraph to lift CTR above ${Math.round(targetCtr * 100)}%.`
          : `Expand structured headings, FAQ schema, and internal links targeting "${item.query}" to break into Top 5.`,
    });
  }

  return wins
    .sort((a, b) => b.potentialClicks - a.potentialClicks || b.impressions - a.impressions)
    .slice(0, limit);
}

export function computeContentDecay(
  dataset: AnalyticsDataset,
  options: { limit?: number; minPriorClicks?: number; minDropPercent?: number } = {},
): ContentDecayRow[] {
  const limit = Math.max(1, Math.min(options.limit ?? 10, 50));
  const minPriorClicks = Math.max(1, options.minPriorClicks ?? 15);
  const minDropPercent = Math.max(5, options.minDropPercent ?? 15);

  const recentStart = shiftIsoDate(dataset.referenceDate, -27);
  const priorEnd = shiftIsoDate(dataset.referenceDate, -28);
  const priorStart = shiftIsoDate(dataset.referenceDate, -55);

  const recentAgg = new Map<
    string,
    { clicks: number; posWeight: number; imp: number }
  >();
  const priorAgg = new Map<
    string,
    { clicks: number; posWeight: number; imp: number }
  >();

  for (const row of dataset.searchMetrics) {
    if (row.date >= recentStart && row.date <= dataset.referenceDate) {
      const cur = recentAgg.get(row.page_url) ?? { clicks: 0, posWeight: 0, imp: 0 };
      cur.clicks += row.clicks;
      cur.posWeight += row.position * Math.max(1, row.impressions);
      cur.imp += Math.max(1, row.impressions);
      recentAgg.set(row.page_url, cur);
    } else if (row.date >= priorStart && row.date <= priorEnd) {
      const cur = priorAgg.get(row.page_url) ?? { clicks: 0, posWeight: 0, imp: 0 };
      cur.clicks += row.clicks;
      cur.posWeight += row.position * Math.max(1, row.impressions);
      cur.imp += Math.max(1, row.impressions);
      priorAgg.set(row.page_url, cur);
    }
  }

  const auditsByPage = new Map<string, PageAuditRecord>();
  for (const audit of dataset.latestAudits) {
    const existing = auditsByPage.get(audit.page_url);
    if (!existing || audit.audited_at > existing.audited_at) {
      auditsByPage.set(audit.page_url, audit);
    }
  }

  const aiRecent = new Map<string, number>();
  for (const hit of filterByWindow(dataset.crawlerHits, dataset.referenceDate, 28)) {
    aiRecent.set(hit.page_url, (aiRecent.get(hit.page_url) ?? 0) + hit.requests);
  }

  const decayRows: ContentDecayRow[] = [];
  for (const [pageUrl, prior] of priorAgg.entries()) {
    if (prior.clicks < minPriorClicks) continue;
    const recent = recentAgg.get(pageUrl) ?? { clicks: 0, posWeight: 0, imp: 1 };
    const clickDelta = recent.clicks - prior.clicks;
    if (clickDelta >= 0) continue;

    const dropPercent = roundTwo((Math.abs(clickDelta) / prior.clicks) * 100);
    if (dropPercent < minDropPercent) continue;

    const recentPosition = roundTwo(recent.posWeight / Math.max(1, recent.imp));
    const priorPosition = roundTwo(prior.posWeight / Math.max(1, prior.imp));
    const audit = auditsByPage.get(pageUrl);
    const geoScore = audit ? audit.geo_score : null;

    decayRows.push({
      pageUrl,
      path: extractPath(pageUrl),
      recentClicks: recent.clicks,
      priorClicks: prior.clicks,
      clickDelta,
      dropPercent,
      recentPosition,
      priorPosition,
      geoScore,
      aiHits28d: aiRecent.get(pageUrl) ?? 0,
      recommendation:
        geoScore !== null && geoScore < 70
          ? `Refresh stale facts, update dateModified JSON-LD, and raise GEO score from ${geoScore} above 75.`
          : `Audit SERP competitors, refresh 2027 benchmarks, and strengthen internal anchor links to recover lost clicks.`,
    });
  }

  return decayRows
    .sort((a, b) => a.clickDelta - b.clickDelta || b.dropPercent - a.dropPercent)
    .slice(0, limit);
}

export function computeKeywordCannibalization(
  dataset: AnalyticsDataset,
  options: { days?: number; minImpressions?: number; limit?: number } = {},
): CannibalizationRow[] {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const minImpressions = Math.max(20, options.minImpressions ?? 150);
  const limit = Math.max(1, Math.min(options.limit ?? 8, 30));

  const windowRows = filterByWindow(
    dataset.searchMetrics,
    dataset.referenceDate,
    days,
  ).filter((r) => r.query.trim().length > 0);

  const byQuery = new Map<
    string,
    {
      displayQuery: string;
      pages: Map<
        string,
        { clicks: number; impressions: number; posWeight: number }
      >;
    }
  >();

  for (const row of windowRows) {
    const norm = row.query.trim().toLowerCase();
    const entry = byQuery.get(norm) ?? {
      displayQuery: row.query.trim(),
      pages: new Map(),
    };
    const p = entry.pages.get(row.page_url) ?? {
      clicks: 0,
      impressions: 0,
      posWeight: 0,
    };
    p.clicks += row.clicks;
    p.impressions += row.impressions;
    p.posWeight += row.position * Math.max(1, row.impressions);
    entry.pages.set(row.page_url, p);
    byQuery.set(norm, entry);
  }

  const results: CannibalizationRow[] = [];
  for (const entry of byQuery.values()) {
    if (entry.pages.size < 2) continue;

    let totalImpressions = 0;
    let totalClicks = 0;
    for (const p of entry.pages.values()) {
      totalImpressions += p.impressions;
      totalClicks += p.clicks;
    }
    if (totalImpressions < minImpressions) continue;

    const pages = [...entry.pages.entries()]
      .map(([pageUrl, stats]) => ({
        pageUrl,
        path: extractPath(pageUrl),
        clicks: stats.clicks,
        impressions: stats.impressions,
        position: roundTwo(stats.posWeight / Math.max(1, stats.impressions)),
        sharePercent: roundTwo((stats.impressions / totalImpressions) * 100),
      }))
      .sort((a, b) => b.impressions - a.impressions);

    const secondaryShare = pages[1]?.sharePercent ?? 0;
    if (secondaryShare < 15) continue;

    results.push({
      query: entry.displayQuery,
      totalImpressions,
      totalClicks,
      pageCount: pages.length,
      pages,
      recommendation: `Consolidate canonical signals onto ${pages[0]!.path} or differentiate search intent between ${pages[0]!.path} and ${pages[1]!.path}.`,
    });
  }

  return results
    .sort((a, b) => b.totalImpressions - a.totalImpressions)
    .slice(0, limit);
}

export function computeAiBlindSpots(
  dataset: AnalyticsDataset,
  options: { days?: number; minAiHits?: number; limit?: number } = {},
): AiBlindSpotRow[] {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const minAiHits = Math.max(5, options.minAiHits ?? 25);
  const limit = Math.max(1, Math.min(options.limit ?? 10, 50));

  const funnel = computeGeoFunnel(dataset, { days, limit: 200 });
  const spots: AiBlindSpotRow[] = [];

  for (const row of funnel) {
    if (row.aiHitsTotal < minAiHits) continue;
    const reasons: string[] = [];
    if (row.geoScore === null) {
      reasons.push("Unaudited page receiving active AI crawler traffic");
    } else if (row.geoScore < 70) {
      reasons.push(`Low GEO score (${row.geoScore}/100)`);
    }
    if (row.llmsTxtStatus === "missing" || row.llmsTxtStatus === "invalid_html") {
      reasons.push(`llms.txt is ${row.llmsTxtStatus}`);
    } else if (row.llmsTxtStatus === "partial") {
      reasons.push("llms.txt is incomplete (partial)");
    }
    if (row.aiSearchAllowed !== null && row.aiSearchAllowed < 5) {
      reasons.push(`Only ${row.aiSearchAllowed}/5 AI Search bots allowed`);
    }
    if (row.aiErrorRate >= 0.05) {
      reasons.push(`${Math.round(row.aiErrorRate * 100)}% 4xx/5xx error rate`);
    }

    if (reasons.length === 0) continue;

    const severity: "high" | "medium" =
      row.geoScore === null || row.geoScore < 60 || row.aiHitsTotal >= 150
        ? "high"
        : "medium";

    spots.push({
      pageUrl: row.pageUrl,
      path: row.path,
      aiHits: row.aiHitsTotal,
      aiSearchHits: row.aiHitsSearch,
      aiAgentHits: row.aiHitsAgent,
      geoScore: row.geoScore,
      seoScore: row.seoScore,
      llmsTxtStatus: row.llmsTxtStatus,
      aiSearchAllowed: row.aiSearchAllowed,
      clicks: row.clicks,
      severity,
      reasons,
      recommendedAction:
        row.geoScore === null
          ? `Run a live CiteDock audit on ${row.path} and deploy the generated Fix Kit.`
          : `Deploy Fix Kit (llms.txt + linked JSON-LD @graph + clear robots.txt AI search rules) to lift ${row.path} past GEO 75.`,
    });
  }

  return spots
    .sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === "high" ? -1 : 1;
      return b.aiHits - a.aiHits;
    })
    .slice(0, limit);
}

export function computeAiCrawlerActivity(
  dataset: AnalyticsDataset,
  options: { days?: number } = {},
): AiCrawlerActivitySummary {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const crawlerWindow = filterByWindow(
    dataset.crawlerHits,
    dataset.referenceDate,
    days,
  );

  let totalRequests = 0;
  let search = 0;
  let agent = 0;
  let training = 0;
  let status2xx = 0;
  let status4xx5xx = 0;

  const botStatsMap = new Map<
    string,
    {
      requests: number;
      status2xx: number;
      status4xx5xx: number;
      pages: Set<string>;
    }
  >();

  const pageMap = new Map<
    string,
    {
      requests: number;
      searchHits: number;
      agentHits: number;
      trainingHits: number;
      errors: number;
    }
  >();

  for (const row of crawlerWindow) {
    totalRequests += row.requests;
    if (row.bot_category === "search") search += row.requests;
    else if (row.bot_category === "agent") agent += row.requests;
    else training += row.requests;
    status2xx += row.status_2xx;
    status4xx5xx += row.status_4xx_5xx;

    const b = botStatsMap.get(row.bot_name) ?? {
      requests: 0,
      status2xx: 0,
      status4xx5xx: 0,
      pages: new Set<string>(),
    };
    b.requests += row.requests;
    b.status2xx += row.status_2xx;
    b.status4xx5xx += row.status_4xx_5xx;
    b.pages.add(row.page_url);
    botStatsMap.set(row.bot_name, b);

    const p = pageMap.get(row.page_url) ?? {
      requests: 0,
      searchHits: 0,
      agentHits: 0,
      trainingHits: 0,
      errors: 0,
    };
    p.requests += row.requests;
    if (row.bot_category === "search") p.searchHits += row.requests;
    else if (row.bot_category === "agent") p.agentHits += row.requests;
    else p.trainingHits += row.requests;
    p.errors += row.status_4xx_5xx;
    pageMap.set(row.page_url, p);
  }

  const bots: BotActivityStat[] = AI_ECOSYSTEM_BOTS.map((def) => {
    const stat = botStatsMap.get(def.agent);
    const requests = stat?.requests ?? 0;
    const s2 = stat?.status2xx ?? 0;
    const sErr = stat?.status4xx5xx ?? 0;
    return {
      botName: def.agent,
      vendor: def.vendor,
      category: def.category,
      purpose: def.purpose,
      requests,
      status2xx: s2,
      status4xx5xx: sErr,
      errorRate: requests > 0 ? roundFour(sErr / requests) : 0,
      uniquePages: stat?.pages.size ?? 0,
    };
  }).sort((a, b) => b.requests - a.requests);

  const topPages = [...pageMap.entries()]
    .map(([pageUrl, stats]) => ({
      pageUrl,
      path: extractPath(pageUrl),
      requests: stats.requests,
      searchHits: stats.searchHits,
      agentHits: stats.agentHits,
      trainingHits: stats.trainingHits,
      errorRate: stats.requests > 0 ? roundFour(stats.errors / stats.requests) : 0,
    }))
    .sort((a, b) => b.requests - a.requests)
    .slice(0, 15);

  const blindSpots = computeAiBlindSpots(dataset, { days, limit: 10 });

  return {
    mode: dataset.mode,
    demoMode: dataset.mode === "demo",
    domain: dataset.domain,
    days,
    totalRequests,
    byCategory: { search, agent, training },
    status2xx,
    status4xx5xx,
    errorRate: totalRequests > 0 ? roundFour(status4xx5xx / totalRequests) : 0,
    bots,
    topPages,
    blindSpots,
  };
}

export function computeInsightsBundle(
  dataset: AnalyticsDataset,
  options: { days?: number } = {},
): InsightsBundle {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  return {
    mode: dataset.mode,
    demoMode: dataset.mode === "demo",
    domain: dataset.domain,
    days,
    quickWins: computeQuickWins(dataset, { days, limit: 8 }),
    contentDecay: computeContentDecay(dataset, { limit: 8 }),
    cannibalization: computeKeywordCannibalization(dataset, { days, limit: 6 }),
    aiBlindSpots: computeAiBlindSpots(dataset, { days, limit: 8 }),
  };
}

export function computeOverviewSummary(
  dataset: AnalyticsDataset,
  connectors: ConnectorConfigStatus,
  options: { days?: number } = {},
): OverviewSummary {
  const days = Math.max(1, Math.min(options.days ?? 28, 365));
  const searchWindow = filterByWindow(
    dataset.searchMetrics,
    dataset.referenceDate,
    days,
  );
  const crawlerWindow = filterByWindow(
    dataset.crawlerHits,
    dataset.referenceDate,
    days,
  );

  let clicks = 0;
  let impressions = 0;
  let gscClicks = 0;
  let bingClicks = 0;
  let posWeight = 0;
  let posImpressions = 0;

  const trendMap = new Map<string, DailyTrendPoint>();
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = shiftIsoDate(dataset.referenceDate, -i);
    trendMap.set(date, { date, clicks: 0, impressions: 0, aiHits: 0 });
  }

  for (const row of searchWindow) {
    clicks += row.clicks;
    impressions += row.impressions;
    if (row.source === "gsc") gscClicks += row.clicks;
    else bingClicks += row.clicks;
    if (row.position > 0) {
      const w = Math.max(1, row.impressions);
      posWeight += row.position * w;
      posImpressions += w;
    }
    const pt = trendMap.get(row.date);
    if (pt) {
      pt.clicks += row.clicks;
      pt.impressions += row.impressions;
    }
  }

  let aiHitsTotal = 0;
  let aiSearchHits = 0;
  let aiAgentHits = 0;
  let aiTrainingHits = 0;

  for (const row of crawlerWindow) {
    aiHitsTotal += row.requests;
    if (row.bot_category === "search") aiSearchHits += row.requests;
    else if (row.bot_category === "agent") aiAgentHits += row.requests;
    else aiTrainingHits += row.requests;

    const pt = trendMap.get(row.date);
    if (pt) {
      pt.aiHits += row.requests;
    }
  }

  const latestByPage = new Map<string, PageAuditRecord>();
  for (const a of dataset.latestAudits) {
    const existing = latestByPage.get(a.page_url);
    if (!existing || a.audited_at > existing.audited_at) {
      latestByPage.set(a.page_url, a);
    }
  }
  const audits = [...latestByPage.values()];
  const avgGeoScore =
    audits.length > 0
      ? roundTwo(audits.reduce((s, a) => s + a.geo_score, 0) / audits.length)
      : null;
  const avgSeoScore =
    audits.length > 0
      ? roundTwo(audits.reduce((s, a) => s + a.seo_score, 0) / audits.length)
      : null;
  const avgReadinessScore =
    audits.length > 0
      ? roundTwo(
          audits.reduce((s, a) => s + a.readiness_score, 0) / audits.length,
        )
      : null;

  const insights = computeInsightsBundle(dataset, { days });

  return {
    mode: dataset.mode,
    demoMode: dataset.mode === "demo",
    domain: dataset.domain,
    siteUrl: dataset.siteUrl,
    days,
    kpis: {
      clicks,
      impressions,
      ctr: impressions > 0 ? roundFour(clicks / impressions) : 0,
      avgPosition: posImpressions > 0 ? roundTwo(posWeight / posImpressions) : 0,
      gscClicks,
      bingClicks,
      aiHitsTotal,
      aiSearchHits,
      aiAgentHits,
      aiTrainingHits,
      auditedPages: audits.length,
      avgGeoScore,
      avgSeoScore,
      avgReadinessScore,
      quickWinCount: insights.quickWins.length,
      decayCount: insights.contentDecay.length,
      blindSpotCount: insights.aiBlindSpots.length,
      cannibalizationCount: insights.cannibalization.length,
    },
    dailyTrend: [...trendMap.values()],
    connectors,
  };
}
