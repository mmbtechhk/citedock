import { AI_ECOSYSTEM_BOTS, type AiBotCategory } from "@citedock/core";
import type { AiCrawlerHitRow, WorkerFetch } from "../types.js";

const CLOUDFLARE_GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";

export interface CfBotsConnectorConfig {
  apiToken: string;
  zoneId: string;
  siteOrigin: string;
}

export interface CfBotsSyncOptions {
  days?: number;
  now?: Date;
  limit?: number;
  fetcher?: WorkerFetch;
}

export interface CfAdaptiveGroupRow {
  count?: number;
  dimensions?: {
    date?: string;
    clientRequestPath?: string;
    userAgent?: string;
    edgeResponseStatus?: number;
  };
}

export interface CfGraphqlBotsResponse {
  data?: {
    viewer?: {
      zones?: Array<{
        httpRequestsAdaptiveGroups?: CfAdaptiveGroupRow[];
      }>;
    };
  };
  errors?: Array<{ message?: string }>;
}

// Sort longest agent tokens first so specific bots (e.g. `OAI-SearchBot`, `Claude-SearchBot`,
// `Google-Extended`, `ChatGPT-User`) match before shorter prefixes (`Googlebot`, `GPTBot`).
const SORTED_BOT_MATCHERS = [...AI_ECOSYSTEM_BOTS]
  .sort((a, b) => b.agent.length - a.agent.length)
  .map((bot) => ({
    botName: bot.agent,
    botCategory: bot.category,
    tokenLower: bot.agent.toLowerCase(),
  }));

/**
 * Classifies an incoming HTTP User-Agent string into CiteDock's 14-bot 3-tier
 * AI ecosystem matrix (`search`, `agent`, `training`), or returns `null` if unmatched.
 */
export function classifyAiBotUserAgent(
  userAgent: string,
): { botName: string; botCategory: AiBotCategory } | null {
  const lower = userAgent.toLowerCase();
  if (!lower) return null;
  for (const matcher of SORTED_BOT_MATCHERS) {
    if (lower.includes(matcher.tokenLower)) {
      return {
        botName: matcher.botName,
        botCategory: matcher.botCategory,
      };
    }
  }
  return null;
}

export function buildCfBotsGraphqlQuery(): string {
  return `
query CiteDockAiCrawlerHits($zoneTag: String!, $since: Date!, $until: Date!, $limit: Int!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequestsAdaptiveGroups(
        limit: $limit
        filter: { date_geq: $since, date_leq: $until }
        orderBy: [count_DESC]
      ) {
        count
        dimensions {
          date
          clientRequestPath
          userAgent
          edgeResponseStatus
        }
      }
    }
  }
}
`.trim();
}

export function parseCfBotsResponse(
  payload: CfGraphqlBotsResponse,
  propertyId: number,
  siteOrigin: string,
): AiCrawlerHitRow[] {
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const msg = payload.errors.map((e) => e.message ?? "GraphQL error").join("; ");
    throw new Error(`Cloudflare GraphQL error: ${msg}`);
  }

  const zones = payload.data?.viewer?.zones ?? [];
  const groups = zones.flatMap((z) => z.httpRequestsAdaptiveGroups ?? []);
  const cleanOrigin = siteOrigin.replace(/\/+$/, "");

  const aggregated = new Map<string, AiCrawlerHitRow>();

  for (const group of groups) {
    const dims = group.dimensions;
    if (!dims?.date || !dims.userAgent) continue;

    const classified = classifyAiBotUserAgent(dims.userAgent);
    if (!classified) continue;

    const date = dims.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

    const rawPath = (dims.clientRequestPath ?? "/").split("?")[0] || "/";
    const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    const pageUrl = `${cleanOrigin}${path}`;

    const requests = Math.max(0, Math.round(Number(group.count ?? 0)));
    if (requests === 0) continue;

    const status = Number(dims.edgeResponseStatus ?? 0);
    const is2xx = status >= 200 && status < 300;
    const isErr = status >= 400;

    const key = `${date}|${pageUrl}|${classified.botName}`;
    const existing = aggregated.get(key);
    if (existing) {
      existing.requests += requests;
      if (is2xx) existing.status_2xx += requests;
      if (isErr) existing.status_4xx_5xx += requests;
    } else {
      aggregated.set(key, {
        property_id: propertyId,
        date,
        page_url: pageUrl,
        bot_name: classified.botName,
        bot_category: classified.botCategory,
        requests,
        status_2xx: is2xx ? requests : 0,
        status_4xx_5xx: isErr ? requests : 0,
      });
    }
  }

  return [...aggregated.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || b.requests - a.requests,
  );
}

export async function fetchCfAiBotHits(
  config: CfBotsConnectorConfig,
  propertyId: number,
  options: CfBotsSyncOptions = {},
): Promise<{ rows: AiCrawlerHitRow[]; since: string; until: string }> {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? new Date();
  const days = Math.max(1, Math.min(options.days ?? 3, 30));
  const limit = Math.max(100, Math.min(options.limit ?? 5000, 10_000));

  const untilDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const sinceDate = new Date(untilDate.getTime() - (days - 1) * 86_400_000);
  const since = sinceDate.toISOString().slice(0, 10);
  const until = untilDate.toISOString().slice(0, 10);

  const response = await fetcher(CLOUDFLARE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      query: buildCfBotsGraphqlQuery(),
      variables: {
        zoneTag: config.zoneId,
        since,
        until,
        limit,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Cloudflare Analytics API failed (${response.status}): ${errText.slice(0, 200)}`,
    );
  }

  const payload = (await response.json()) as CfGraphqlBotsResponse;
  const rows = parseCfBotsResponse(payload, propertyId, config.siteOrigin);
  return { rows, since, until };
}
