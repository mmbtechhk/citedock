import { parse } from "node-html-parser";
import { looksLikeHtmlContent } from "./fetch.js";
import { utf8ByteLength } from "./text.js";

export type AiBotCategory = "search" | "agent" | "training";

export type AiBotAccessStatus =
  | "allowed"
  | "blocked"
  | "partial"
  | "implicit_allowed";

export interface AiBotDefinition {
  agent: string;
  vendor: string;
  category: AiBotCategory;
  purpose: string;
}

/** 14-Bot 3-Tier 2027 AI Crawler & Agent Matrix: 5 Search, 4 Live Agents, 5 Training. */
export const AI_ECOSYSTEM_BOTS: readonly AiBotDefinition[] = [
  // Tier 1: AI Search & Citation Crawlers (5)
  {
    agent: "OAI-SearchBot",
    vendor: "OpenAI",
    category: "search",
    purpose: "ChatGPT Search & citations",
  },
  {
    agent: "Claude-SearchBot",
    vendor: "Anthropic",
    category: "search",
    purpose: "Claude Search & citations",
  },
  {
    agent: "PerplexityBot",
    vendor: "Perplexity",
    category: "search",
    purpose: "Perplexity Search & citations",
  },
  {
    agent: "Googlebot",
    vendor: "Google",
    category: "search",
    purpose: "Google Search & AI Overviews",
  },
  {
    agent: "Bingbot",
    vendor: "Microsoft",
    category: "search",
    purpose: "Bing & Copilot Search",
  },
  // Tier 2: Live User-Triggered AI Agents (4)
  {
    agent: "ChatGPT-User",
    vendor: "OpenAI",
    category: "agent",
    purpose: "ChatGPT live user browsing",
  },
  {
    agent: "Claude-User",
    vendor: "Anthropic",
    category: "agent",
    purpose: "Claude live user fetch",
  },
  {
    agent: "Perplexity-User",
    vendor: "Perplexity",
    category: "agent",
    purpose: "Perplexity live user fetch",
  },
  {
    agent: "MistralAI-User",
    vendor: "Mistral",
    category: "agent",
    purpose: "Mistral Le Chat live agent",
  },
  // Tier 3: AI Model Training Crawlers (5)
  {
    agent: "GPTBot",
    vendor: "OpenAI",
    category: "training",
    purpose: "OpenAI model training",
  },
  {
    agent: "ClaudeBot",
    vendor: "Anthropic",
    category: "training",
    purpose: "Anthropic model training",
  },
  {
    agent: "Google-Extended",
    vendor: "Google",
    category: "training",
    purpose: "Gemini / Vertex AI training",
  },
  {
    agent: "Applebot-Extended",
    vendor: "Apple",
    category: "training",
    purpose: "Apple Intelligence training",
  },
  {
    agent: "Meta-ExternalAgent",
    vendor: "Meta",
    category: "training",
    purpose: "Meta AI model training",
  },
] as const;

export interface AiCrawlerEntry extends AiBotDefinition {
  status: AiBotAccessStatus;
  /** True when the audited page path is not blocked for this bot. */
  currentPathAllowed: boolean;
  /** Winning User-agent token in robots.txt (exact bot token, "*", or null). */
  matchedAgent: string | null;
  /** Winning directive (e.g. "Disallow: /", "Allow: /"), or null. */
  matchedRule: string | null;
  /** Disallow paths restricting other sections of the site. */
  restrictedPaths: string[];
}

export type ContentSignalValue = "yes" | "no" | "unspecified";

export interface ContentSignalsAudit {
  hasContentSignal: boolean;
  aiTrain: ContentSignalValue;
  search: ContentSignalValue;
  aiInput: ContentSignalValue;
  rawDirectives: string[];
  metaDirectives: {
    noai: boolean;
    noimageai: boolean;
    nosnippet: boolean;
    noindex: boolean;
    maxSnippet: number | null;
    rawTags: string[];
  };
}

export type LlmsTxtStatus = "valid" | "partial" | "invalid_html" | "missing";
export type LlmsTxtGrade = "A" | "B" | "C" | "D" | "missing";

export interface LlmsTxtAudit {
  present: boolean;
  status: LlmsTxtStatus;
  httpStatus: number | null;
  byteSize: number;
  hasH1Title: boolean;
  h1Title: string | null;
  hasSummaryBlockquote: boolean;
  summaryExcerpt: string | null;
  h2SectionCount: number;
  sections: string[];
  markdownLinkCount: number;
  describedLinkCount: number;
  score: number;
  grade: LlmsTxtGrade;
  issues: string[];
  llmsFullTxtPresent: boolean;
  markdownDiscovery: {
    hasMarkdownAlternateLink: boolean;
    markdownAlternateHref: string | null;
    hasLlmsTxtLinkInHtml: boolean;
    acceptsMarkdownHeader: boolean;
  };
}

export type AiPolicyProfile =
  | "open"
  | "search_only"
  | "restricted"
  | "blocked_all";

export interface AiEcosystemReport {
  robotsPresent: boolean;
  robotsConfirmed: boolean;
  robotsStatus: number | null;
  sitemapsInRobots: string[];
  crawlers: AiCrawlerEntry[];
  summary: {
    searchAllowed: number;
    searchTotal: number;
    agentAllowed: number;
    agentTotal: number;
    trainingAllowed: number;
    trainingBlocked: number;
    trainingTotal: number;
    policyProfile: AiPolicyProfile;
  };
  contentSignals: ContentSignalsAudit;
  llmsTxt: LlmsTxtAudit;
}

export interface AiEcosystemInput {
  robotsText: string | null;
  robotsStatus?: number | null;
  path?: string;
  html: string | null;
  xRobotsTag?: string | null;
  llmsTxtBody: string | null;
  llmsTxtStatus?: number | null;
  llmsFullTxtPresent?: boolean;
  markdownHeaderSupported?: boolean;
}

interface RobotsDirective {
  field: string;
  value: string;
}

interface RobotsRule {
  allow: boolean;
  path: string;
  raw: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  hasEmptyDisallow: boolean;
}

function parseDirectives(text: string): RobotsDirective[] {
  const cleaned = text.replace(/^\uFEFF/, "");
  const directives: RobotsDirective[] = [];
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (!field) continue;
    directives.push({ field, value });
  }
  return directives;
}

function parseGroups(directives: RobotsDirective[]): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | undefined;
  let seenRuleInGroup = false;

  for (const { field, value } of directives) {
    if (field === "user-agent") {
      if (!current || seenRuleInGroup) {
        current = { agents: [], rules: [], hasEmptyDisallow: false };
        groups.push(current);
        seenRuleInGroup = false;
      }
      if (value !== "") current.agents.push(value);
      continue;
    }

    if (!current) continue;

    if (field === "allow" || field === "disallow") {
      seenRuleInGroup = true;
      if (field === "disallow" && value === "") {
        current.hasEmptyDisallow = true;
      } else if (value.startsWith("/")) {
        current.rules.push({
          allow: field === "allow",
          path: value,
          raw: `${field === "allow" ? "Allow" : "Disallow"}: ${value}`,
        });
      }
    } else if (
      field === "crawl-delay" ||
      field === "content-signal" ||
      field === "content-usage"
    ) {
      seenRuleInGroup = true;
    }
  }

  return groups;
}

function ruleMatchesPath(rulePath: string, targetPath: string): boolean {
  const anchored = rulePath.endsWith("$");
  const core = anchored ? rulePath.slice(0, -1) : rulePath;
  const escaped = core
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${escaped}${anchored ? "$" : ""}`).test(targetPath);
}

function ruleMatchLength(rulePath: string): number {
  return rulePath.replace(/[*$]/g, "").length;
}

export function evaluateAiBotRobots(
  robotsText: string | null,
  agent: string,
  path = "/",
): Omit<AiCrawlerEntry, keyof AiBotDefinition> {
  if (robotsText === null) {
    return {
      status: "implicit_allowed",
      currentPathAllowed: true,
      matchedAgent: null,
      matchedRule: null,
      restrictedPaths: [],
    };
  }

  const targetPath = path.startsWith("/") ? path : `/${path}`;
  const directives = parseDirectives(robotsText);
  const groups = parseGroups(directives);
  const lowerAgent = agent.toLowerCase();

  // RFC 9309: exact product-token match takes precedence over wildcard "*".
  const exactGroups = groups.filter((group) =>
    group.agents.some((ua) => ua.toLowerCase() === lowerAgent),
  );
  const wildcardGroups =
    exactGroups.length === 0
      ? groups.filter((group) => group.agents.some((ua) => ua === "*"))
      : [];

  const winningGroups = exactGroups.length > 0 ? exactGroups : wildcardGroups;
  if (winningGroups.length === 0) {
    return {
      status: "implicit_allowed",
      currentPathAllowed: true,
      matchedAgent: null,
      matchedRule: null,
      restrictedPaths: [],
    };
  }

  const matchedAgent = exactGroups.length > 0 ? agent : "*";
  const allRules = winningGroups.flatMap((group) => group.rules);
  const hasEmptyDisallow = winningGroups.some((group) => group.hasEmptyDisallow);
  const restrictedPaths = [
    ...new Set(allRules.filter((rule) => !rule.allow).map((rule) => rule.path)),
  ];

  const matchingRules = allRules
    .filter((rule) => ruleMatchesPath(rule.path, targetPath))
    .sort(
      (a, b) =>
        ruleMatchLength(b.path) - ruleMatchLength(a.path) ||
        b.path.length - a.path.length ||
        Number(b.allow) - Number(a.allow),
    );

  const winner = matchingRules[0] ?? null;

  if (winner && !winner.allow) {
    return {
      status: "blocked",
      currentPathAllowed: false,
      matchedAgent,
      matchedRule: winner.raw,
      restrictedPaths,
    };
  }

  if (restrictedPaths.length > 0) {
    return {
      status: "partial",
      currentPathAllowed: true,
      matchedAgent,
      matchedRule: winner ? winner.raw : `Disallow: ${restrictedPaths[0]}`,
      restrictedPaths,
    };
  }

  if (winner && winner.allow) {
    return {
      status: "allowed",
      currentPathAllowed: true,
      matchedAgent,
      matchedRule: winner.raw,
      restrictedPaths: [],
    };
  }

  if (hasEmptyDisallow) {
    return {
      status: "allowed",
      currentPathAllowed: true,
      matchedAgent,
      matchedRule: "Disallow:",
      restrictedPaths: [],
    };
  }

  return {
    status: "implicit_allowed",
    currentPathAllowed: true,
    matchedAgent,
    matchedRule: null,
    restrictedPaths: [],
  };
}

export function analyzeRobotsMatrix(
  robotsText: string | null,
  path = "/",
): AiCrawlerEntry[] {
  return AI_ECOSYSTEM_BOTS.map((bot) => ({
    ...bot,
    ...evaluateAiBotRobots(robotsText, bot.agent, path),
  }));
}

function normalizeSignalValue(raw: string | undefined): ContentSignalValue {
  if (!raw) return "unspecified";
  const lower = raw.trim().toLowerCase();
  if (lower === "yes" || lower === "y" || lower === "allow" || lower === "true") {
    return "yes";
  }
  if (lower === "no" || lower === "n" || lower === "disallow" || lower === "false") {
    return "no";
  }
  return "unspecified";
}

const META_ROBOTS_NAMES = new Set([
  "robots",
  "googlebot",
  "bingbot",
  "gptbot",
  "oai-searchbot",
  "claudebot",
  "claude-searchbot",
  "perplexitybot",
  "ccbot",
  "anthropic-ai",
]);

export function parseContentSignals(
  robotsText: string | null,
  html: string | null,
  xRobotsTag?: string | null,
): ContentSignalsAudit {
  let aiTrain: ContentSignalValue = "unspecified";
  let search: ContentSignalValue = "unspecified";
  let aiInput: ContentSignalValue = "unspecified";
  const rawDirectives: string[] = [];

  if (robotsText !== null) {
    for (const directive of parseDirectives(robotsText)) {
      if (directive.field === "content-signal") {
        rawDirectives.push(`Content-Signal: ${directive.value}`);
        for (const pair of directive.value.split(/[,;]/)) {
          const eq = pair.indexOf("=");
          if (eq < 0) continue;
          const key = pair.slice(0, eq).trim().toLowerCase();
          const val = normalizeSignalValue(pair.slice(eq + 1));
          if (val === "unspecified") continue;
          if (key === "ai-train") aiTrain = val;
          else if (key === "search") search = val;
          else if (key === "ai-input") aiInput = val;
        }
      } else if (
        directive.field === "tdm-reservation" ||
        directive.field === "tdm-policy"
      ) {
        rawDirectives.push(`${directive.field}: ${directive.value}`);
      }
    }
  }

  const rawTags: string[] = [];
  if (html) {
    const root = parse(html);
    for (const node of root.querySelectorAll("meta")) {
      const name = (node.getAttribute("name") ?? "").trim().toLowerCase();
      if (!META_ROBOTS_NAMES.has(name)) continue;
      const content = (node.getAttribute("content") ?? "").trim();
      if (content) rawTags.push(`${name}: ${content}`);
    }
  }
  if (xRobotsTag && xRobotsTag.trim() !== "") {
    rawTags.push(`x-robots-tag: ${xRobotsTag.trim()}`);
  }

  let noai = false;
  let noimageai = false;
  let nosnippet = false;
  let noindex = false;
  let maxSnippet: number | null = null;

  for (const tag of rawTags) {
    const valuePart = tag.slice(tag.indexOf(":") + 1);
    if (/\bnoai\b/i.test(valuePart)) noai = true;
    if (/\bnoimageai\b/i.test(valuePart)) noimageai = true;
    if (/\bnosnippet\b/i.test(valuePart)) nosnippet = true;
    if (/\b(?:noindex|none)\b/i.test(valuePart)) noindex = true;
    const maxSnippetMatch = valuePart.match(/\bmax-snippet\s*:\s*(-?\d+)/i);
    if (maxSnippetMatch) {
      const parsed = Number.parseInt(maxSnippetMatch[1], 10);
      if (!Number.isNaN(parsed)) {
        maxSnippet = maxSnippet === null ? parsed : Math.min(maxSnippet, parsed);
      }
    }
  }

  return {
    hasContentSignal:
      aiTrain !== "unspecified" ||
      search !== "unspecified" ||
      aiInput !== "unspecified",
    aiTrain,
    search,
    aiInput,
    rawDirectives,
    metaDirectives: {
      noai,
      noimageai,
      nosnippet,
      noindex,
      maxSnippet,
      rawTags,
    },
  };
}

function extractMarkdownDiscovery(
  html: string | null | undefined,
  markdownHeaderSupported: boolean,
): LlmsTxtAudit["markdownDiscovery"] {
  let hasMarkdownAlternateLink = false;
  let markdownAlternateHref: string | null = null;
  let hasLlmsTxtLinkInHtml = false;

  if (html) {
    const root = parse(html);
    for (const link of root.querySelectorAll("link")) {
      const rel = (link.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
      const type = (link.getAttribute("type") ?? "").toLowerCase();
      const href = (link.getAttribute("href") ?? "").trim();

      if (
        rel.includes("alternate") &&
        (type.includes("text/markdown") || type.includes("text/x-markdown")) &&
        href
      ) {
        hasMarkdownAlternateLink = true;
        if (!markdownAlternateHref) markdownAlternateHref = href;
      }

      if (href && /(?:^|\/)llms(?:-full)?\.txt(?:$|[?#])/i.test(href)) {
        hasLlmsTxtLinkInHtml = true;
      }
    }

    if (!hasLlmsTxtLinkInHtml) {
      for (const anchor of root.querySelectorAll("a[href]")) {
        const href = (anchor.getAttribute("href") ?? "").trim();
        if (/(?:^|\/)llms(?:-full)?\.txt(?:$|[?#])/i.test(href)) {
          hasLlmsTxtLinkInHtml = true;
          break;
        }
      }
    }
  }

  return {
    hasMarkdownAlternateLink,
    markdownAlternateHref,
    hasLlmsTxtLinkInHtml,
    acceptsMarkdownHeader: markdownHeaderSupported,
  };
}

function stripFencedCodeBlocks(markdown: string): string {
  return markdown.replace(/^```[\s\S]*?^```[ \t]*$/gm, "");
}

export function lintLlmsTxt(
  llmsTxtBody: string | null,
  options?: {
    httpStatus?: number | null;
    llmsFullTxtPresent?: boolean;
    html?: string | null;
    markdownHeaderSupported?: boolean;
  },
): LlmsTxtAudit {
  const httpStatus = options?.httpStatus ?? null;
  const llmsFullTxtPresent = options?.llmsFullTxtPresent ?? false;
  const markdownDiscovery = extractMarkdownDiscovery(
    options?.html,
    options?.markdownHeaderSupported ?? false,
  );

  if (llmsTxtBody === null || llmsTxtBody.trim() === "") {
    return {
      present: false,
      status: "missing",
      httpStatus,
      byteSize: 0,
      hasH1Title: false,
      h1Title: null,
      hasSummaryBlockquote: false,
      summaryExcerpt: null,
      h2SectionCount: 0,
      sections: [],
      markdownLinkCount: 0,
      describedLinkCount: 0,
      score: 0,
      grade: "missing",
      issues: ["No /llms.txt file found at site root."],
      llmsFullTxtPresent,
      markdownDiscovery,
    };
  }

  const cleaned = llmsTxtBody.replace(/^\uFEFF/, "");
  const byteSize = utf8ByteLength(cleaned);

  if (looksLikeHtmlContent(cleaned)) {
    return {
      present: false,
      status: "invalid_html",
      httpStatus,
      byteSize,
      hasH1Title: false,
      h1Title: null,
      hasSummaryBlockquote: false,
      summaryExcerpt: null,
      h2SectionCount: 0,
      sections: [],
      markdownLinkCount: 0,
      describedLinkCount: 0,
      score: 0,
      grade: "D",
      issues: [
        "/llms.txt returned an HTML page (SPA fallback) instead of plain-text Markdown.",
      ],
      llmsFullTxtPresent,
      markdownDiscovery,
    };
  }

  const withoutCode = stripFencedCodeBlocks(cleaned);
  const lines = withoutCode.split(/\r?\n/);

  let h1Title: string | null = null;
  const blockquoteLines: string[] = [];
  let inFirstBlockquote = false;
  const sections: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!h1Title) {
      const h1Match = trimmed.match(/^#\s+(.+)$/);
      if (h1Match) {
        h1Title = h1Match[1].trim();
        continue;
      }
    }
    if (/^>\s*\S/.test(trimmed)) {
      if (blockquoteLines.length === 0 || inFirstBlockquote) {
        inFirstBlockquote = true;
        blockquoteLines.push(trimmed.replace(/^>\s*/, "").trim());
      }
      continue;
    } else if (inFirstBlockquote) {
      inFirstBlockquote = false;
    }

    const h2Match = trimmed.match(/^##\s+(.+)$/);
    if (h2Match) {
      sections.push(h2Match[1].trim());
    }
  }

  const linkRegex = /\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let markdownLinkCount = 0;
  let describedLinkCount = 0;

  for (const line of lines) {
    const matches = [...line.matchAll(linkRegex)];
    if (matches.length === 0) continue;
    markdownLinkCount += matches.length;
    if (/\]\([^)\s]+(?:\s+"[^"]*")?\)\s*[:–—-]\s*\S/.test(line)) {
      describedLinkCount += matches.length;
    }
  }

  const hasH1Title = h1Title !== null && h1Title.length > 0;
  const summaryExcerpt =
    blockquoteLines.length > 0 ? blockquoteLines.join(" ").slice(0, 240) : null;
  const hasSummaryBlockquote = summaryExcerpt !== null;
  const h2SectionCount = sections.length;

  const issues: string[] = [];
  if (!hasH1Title) issues.push("Missing top-level H1 title (# Site Name).");
  if (!hasSummaryBlockquote) {
    issues.push("Missing blockquote summary (> concise site overview).");
  }
  if (h2SectionCount === 0) {
    issues.push("No H2 sections (## Docs, ## Products) organizing key links.");
  }
  if (markdownLinkCount === 0) {
    issues.push(
      "No Markdown links ([Title](https://...)) pointing to canonical pages.",
    );
  } else if (describedLinkCount === 0) {
    issues.push(
      "Add concise descriptions after Markdown links (e.g. - [Docs](url): description).",
    );
  }

  let score = 15;
  if (hasH1Title) score += 20;
  if (hasSummaryBlockquote) score += 20;
  if (h2SectionCount >= 2) score += 20;
  else if (h2SectionCount === 1) score += 10;
  if (markdownLinkCount >= 3) score += 20;
  else if (markdownLinkCount >= 1) score += 10;
  if (describedLinkCount >= 1 && byteSize >= 80 && byteSize <= 65_536) {
    score += 5;
  }

  const grade: LlmsTxtGrade =
    score >= 85 ? "A" : score >= 70 ? "B" : score >= 50 ? "C" : "D";
  const status: LlmsTxtStatus = score >= 70 ? "valid" : "partial";

  return {
    present: true,
    status,
    httpStatus,
    byteSize,
    hasH1Title,
    h1Title,
    hasSummaryBlockquote,
    summaryExcerpt,
    h2SectionCount,
    sections: sections.slice(0, 20),
    markdownLinkCount,
    describedLinkCount,
    score,
    grade,
    issues,
    llmsFullTxtPresent,
    markdownDiscovery,
  };
}

export function analyzeAiEcosystem(input: AiEcosystemInput): AiEcosystemReport {
  const robotsPresent = input.robotsText !== null;
  const robotsStatus = input.robotsStatus ?? (robotsPresent ? 200 : null);
  const robotsConfirmed =
    robotsPresent || robotsStatus === 404 || robotsStatus === 410;

  const sitemapsInRobots =
    input.robotsText !== null
      ? parseDirectives(input.robotsText)
          .filter((d) => d.field === "sitemap" && d.value !== "")
          .map((d) => d.value)
      : [];

  const crawlers = analyzeRobotsMatrix(input.robotsText, input.path ?? "/");
  const searchBots = crawlers.filter((c) => c.category === "search");
  const agentBots = crawlers.filter((c) => c.category === "agent");
  const trainingBots = crawlers.filter((c) => c.category === "training");

  const searchAllowed = searchBots.filter((c) => c.currentPathAllowed).length;
  const agentAllowed = agentBots.filter((c) => c.currentPathAllowed).length;
  const trainingAllowed = trainingBots.filter((c) => c.currentPathAllowed).length;
  const trainingBlocked = trainingBots.length - trainingAllowed;

  let policyProfile: AiPolicyProfile;
  if (searchAllowed === 0) {
    policyProfile = "blocked_all";
  } else if (
    searchAllowed < searchBots.length ||
    agentAllowed < agentBots.length
  ) {
    policyProfile = "restricted";
  } else if (trainingBlocked > 0) {
    policyProfile = "search_only";
  } else {
    policyProfile = "open";
  }

  const contentSignals = parseContentSignals(
    input.robotsText,
    input.html,
    input.xRobotsTag,
  );
  const llmsTxt = lintLlmsTxt(input.llmsTxtBody, {
    httpStatus: input.llmsTxtStatus,
    llmsFullTxtPresent: input.llmsFullTxtPresent,
    html: input.html,
    markdownHeaderSupported: input.markdownHeaderSupported,
  });

  return {
    robotsPresent,
    robotsConfirmed,
    robotsStatus,
    sitemapsInRobots,
    crawlers,
    summary: {
      searchAllowed,
      searchTotal: searchBots.length,
      agentAllowed,
      agentTotal: agentBots.length,
      trainingAllowed,
      trainingBlocked,
      trainingTotal: trainingBots.length,
      policyProfile,
    },
    contentSignals,
    llmsTxt,
  };
}
