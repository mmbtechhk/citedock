import { parse } from "node-html-parser";
import {
  assessContent,
  contentCaps,
  genericLabel,
  hasConcreteDetail,
  overlapRatio,
  readinessCap,
} from "./content-quality.js";
import type { AuditContext } from "./context.js";
import { isExplicitlyHidden } from "./html.js";
import { purposeCap, type PagePurposeAssessment } from "./purpose.js";
import { CORE_SEARCH_CRAWLERS, crawlerBlocked } from "./robots.js";
import { textUnits } from "./text.js";
import {
  clampScore,
  GEO_DIMENSION_IDS,
  GEO_DIMENSION_LABELS,
  gradeForScore,
  roundOne,
  type AuditEffort,
  type AuditFinding,
  type AuditFix,
  type AuditGrade,
  type AuditPriority,
  type AuditSeverity,
  type GeoDimensionId,
  type GeoDimensionScore,
  type GeoSignalScore,
  type ScoreCap,
} from "./types.js";

export const GEO_RULES_VERSION = "geo-2027-v1" as const;
export const MIN_READABLE_UNITS = 120;

export const GEO_DIMENSION_WEIGHTS: Record<GeoDimensionId, number> = {
  crawlability: 0.2,
  readability: 0.25,
  structure: 0.2,
  citability: 0.25,
  entity: 0.1,
};

const GATE_CAPS = {
  fetchFailed: 0,
  blockedAll: 20,
  emptyBody: 20,
} as const;

const EFFORT_COST: Record<AuditEffort, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

interface DraftFinding {
  code: string;
  severity: AuditSeverity;
  title: string;
  detail: string;
  evidence: string[];
  fixCode: string;
}

interface SignalEval {
  code: string;
  weight: number;
  score: number;
  findings: DraftFinding[];
  evidence: string[];
}

interface DimensionEval {
  dimension: GeoDimensionId;
  summary: string;
  signals: SignalEval[];
}

interface FixMeta {
  title: string;
  action: string;
  snippet: string | null;
  effort: AuditEffort;
  recovery: number;
}

const FIX_META: Record<string, FixMeta> = {
  "unblock-ai-crawlers": {
    title: "Allow AI search crawlers and snippets in robots.txt",
    action:
      "Confirm the page should be publicly indexed, then allow OAI-SearchBot, Claude-SearchBot, PerplexityBot, Googlebot, and Bingbot while keeping model-training bots governed separately.",
    snippet: [
      "User-agent: OAI-SearchBot",
      "User-agent: Claude-SearchBot",
      "User-agent: PerplexityBot",
      "User-agent: Googlebot",
      "User-agent: Bingbot",
      "Allow: /",
    ].join("\n"),
    effort: "low",
    recovery: 1.0,
  },
  "verify-robots": {
    title: "Restore reliable HTTP 200 or 404 responses for /robots.txt",
    action:
      "Ensure /robots.txt returns a clean 200 text/plain policy (or 404 if intentionally omitted) instead of 403/5xx/timeouts so crawlers can verify access.",
    snippet: null,
    effort: "medium",
    recovery: 1.0,
  },
  "fix-availability": {
    title: "Resolve page HTTP availability errors",
    action:
      "Ensure the target URL responds with HTTP 200 over valid TLS and does not block standard crawler user agents.",
    snippet: null,
    effort: "medium",
    recovery: 1.0,
  },
  "shorten-redirects": {
    title: "Collapse multi-hop redirect chains",
    action:
      "Consolidate stacked HTTP->HTTPS and apex->www redirects into a single direct 301 redirect to the canonical URL.",
    snippet: null,
    effort: "medium",
    recovery: 0.9,
  },
  "server-render-content": {
    title: "Serve core copy directly in initial server-rendered HTML",
    action:
      "Pre-render primary copy, headings, and key facts with SSR or SSG so non-JS AI crawlers can read the page without executing client bundles.",
    snippet: null,
    effort: "high",
    recovery: 0.9,
  },
  "fix-headings": {
    title: "Clarify H1-H3 heading hierarchy and topic alignment",
    action:
      "Use one descriptive H1 that matches the main body topic and organize sections cleanly with sequential H2/H3 headings.",
    snippet: [
      "<h1>Primary Page Topic</h1>",
      "  <h2>Key Capabilities</h2>",
      "    <h3>Supported Specifications</h3>",
    ].join("\n"),
    effort: "low",
    recovery: 0.8,
  },
  "expand-explanations": {
    title: "Expand substantive explanations into clear, self-contained passages",
    action:
      "Add developed explanatory paragraphs covering how the offering works, scope, prerequisites, and real examples rather than short slogans.",
    snippet: null,
    effort: "medium",
    recovery: 0.7,
  },
  "clarify-purpose": {
    title: "Strengthen page-purpose signals in visible HTML",
    action:
      "Fill in missing topic, specification, audience, or instruction cues expected for this page type.",
    snippet: null,
    effort: "medium",
    recovery: 0.6,
  },
  "add-facts": {
    title: "Add concrete, verifiable details and evidence cues",
    action:
      "Replace generic claims with concrete specifications, benchmarks, limits, procedures, or scoped examples that LLMs can cite accurately.",
    snippet: null,
    effort: "medium",
    recovery: 0.6,
  },
  "remove-repetition": {
    title: "Deduplicate repeated promotional sentences",
    action:
      "Consolidate repeated boilerplate statements and replace duplicates with distinct topic explanations.",
    snippet: null,
    effort: "medium",
    recovery: 0.8,
  },
  "identify-publisher": {
    title: "Clarify publisher, brand, and author identity",
    action:
      "Include an explicit author or organization identity that aligns with visible copy plus accessible About and Contact links.",
    snippet: null,
    effort: "medium",
    recovery: 0.8,
  },
  "add-sources": {
    title: "Add traceable primary references and contact links",
    action:
      "Link to authoritative primary sources, documentation, or verified About/Contact pages so AI engines can corroborate provenance.",
    snippet: null,
    effort: "medium",
    recovery: 0.8,
  },
};

export interface GeoReport {
  version: typeof GEO_RULES_VERSION;
  score: number;
  rawScore: number;
  grade: AuditGrade;
  purpose: PagePurposeAssessment;
  dimensions: Record<GeoDimensionId, GeoDimensionScore>;
  caps: ScoreCap[];
  findings: AuditFinding[];
  fixes: AuditFix[];
  signals: GeoSignalScore[];
}

function rule(
  code: string,
  weight: number,
  score: number,
  finding: DraftFinding,
): SignalEval {
  const bounded = clampScore(score);
  return {
    code,
    weight,
    score: bounded,
    evidence: finding.evidence,
    findings: bounded < 100 ? [finding] : [],
  };
}

function searchCrawlerAccess(ctx: AuditContext) {
  const final = new URL(ctx.fetch.finalUrl);
  const path = final.pathname + final.search;
  const confirmed =
    ctx.fetch.robotsText !== null ||
    ctx.fetch.robotsStatus === 404 ||
    ctx.fetch.robotsStatus === 410;
  return CORE_SEARCH_CRAWLERS.map((agent) => ({
    agent,
    status: !confirmed
      ? ("unknown" as const)
      : crawlerBlocked(ctx.fetch.robotsText, agent, path)
        ? ("blocked" as const)
        : ("allowed" as const),
  }));
}

function googlePreviewRestrictions(ctx: AuditContext): string[] {
  const root = parse(ctx.fetch.html ?? "");
  const directives = root
    .querySelectorAll("meta")
    .filter((node) =>
      ["robots", "googlebot"].includes(
        (node.getAttribute("name") ?? "").toLowerCase(),
      ),
    )
    .map((node) => node.getAttribute("content") ?? "");
  const headers = (ctx.fetch.xRobotsTag ?? "")
    .split(/,(?=\s*[\w-]+\s*:)/)
    .filter(
      (part) => !/^\s*[\w-]+\s*:/.test(part) || /^\s*googlebot\s*:/i.test(part),
    );
  return [...directives, ...headers].filter((value) =>
    /\b(?:noindex|nosnippet|none)\b|\bmax-snippet\s*:\s*0\b/i.test(value),
  );
}

export function hasAnalyzableContent(ctx: AuditContext): boolean {
  const quality = assessContent(ctx.page, ctx.purpose);
  return (
    ctx.fetch.ok &&
    (quality.interfaceSupported ||
      ctx.page.textUnits >= MIN_READABLE_UNITS ||
      (ctx.page.textUnits >= 40 &&
        (quality.concise ||
          (quality.developed.length > 0 && quality.detailed.length > 0))))
  );
}

function usablePassages(ctx: AuditContext): string[] {
  const quality = assessContent(ctx.page, ctx.purpose);
  return quality.unique.filter(
    (value) =>
      textUnits(value).norm >= (quality.concise ? 8 : 25) &&
      hasConcreteDetail(value, quality.concise ? 8 : 20) &&
      !/^(?:這個|這些|上述|它們?|this|these|those|it|they)(?:\s|[，,]|的)/i.test(
        value.trim(),
      ),
  );
}

function evaluateSourceEvidence(ctx: AuditContext) {
  const root = parse(ctx.fetch.html ?? "");
  for (const node of root.querySelectorAll(
    "script, style, noscript, template, [hidden]",
  )) {
    node.remove();
  }
  for (const node of root.querySelectorAll("[style], [aria-hidden]")) {
    if (isExplicitlyHidden(node)) node.remove();
  }

  const final = new URL(ctx.fetch.finalUrl);
  const contacts: string[] = [];
  const references: string[] = [];
  const inBody = root.querySelector("main") ?? root.querySelector("body") ?? root;

  for (const node of root.querySelectorAll("a[href]")) {
    const href = node.getAttribute("href") ?? "";
    if (
      /^mailto:[^\s@?]+@[^\s@?]+\.[^\s@?]+/i.test(href) ||
      (/^tel:/i.test(href) && (href.match(/\d/g) ?? []).length >= 6)
    ) {
      contacts.push(href);
    }
    try {
      const target = new URL(href, final);
      if (
        !["http:", "https:"].includes(target.protocol) ||
        target.username ||
        target.password
      ) {
        continue;
      }
      if (
        target.hostname.replace(/^www\./, "") ===
          final.hostname.replace(/^www\./, "") &&
        /(?:^|\/)(?:contact|about)(?:[-/]|$)|聯絡|關於/i.test(target.pathname)
      ) {
        contacts.push(target.href);
      }
    } catch {
      // Ignore invalid URLs
    }
  }

  for (const node of inBody.querySelectorAll("a[href], blockquote[cite], q[cite]")) {
    const href = node.getAttribute("cite") ?? node.getAttribute("href") ?? "";
    const parent = node.parentNode;
    const nearby =
      parent &&
      !["body", "main", "html"].includes(parent.rawTagName?.toLowerCase()) &&
      textUnits(parent.text).norm <= 180;
    const context = nearby ? parent.text : node.text;
    if (
      !node.hasAttribute("cite") &&
      !/來源|出處|參考|引用|研究|官方文件|\b(?:source|reference|citation|documentation|study|benchmark|docs)\b/i.test(
        context,
      )
    ) {
      continue;
    }
    try {
      const target = new URL(href, final);
      if (
        ["http:", "https:"].includes(target.protocol) &&
        target.hostname.replace(/^www\./, "") !==
          final.hostname.replace(/^www\./, "") &&
        !target.username &&
        !target.password
      ) {
        references.push(target.href);
      }
    } catch {
      // Ignore invalid URLs
    }
  }

  const author =
    root.querySelector('meta[name="author"]')?.getAttribute("content")?.trim() ??
    null;
  const bodyText = (root.querySelector("body") ?? root).structuredText;
  const label = author || ctx.page.title || "";
  const identified =
    !genericLabel(label) &&
    label.length > 0 &&
    overlapRatio(label, author ? bodyText : ctx.page.text) >= 0.6;
  const explicitAuthor = Boolean(
    author && !genericLabel(author) && overlapRatio(author, bodyText) >= 0.6,
  );

  const uniqueContacts = [...new Set(contacts)];
  const contactKinds = new Set(
    uniqueContacts.map((href) =>
      href.startsWith("mailto:")
        ? "email"
        : href.startsWith("tel:")
          ? "phone"
          : /(?:^|\/)(?:about)(?:[-/]|$)|關於/i.test(new URL(href).pathname)
            ? "about"
            : "contact",
    ),
  ).size;

  const identityScore = explicitAuthor
    ? 100
    : !identified
      ? 0
      : contactKinds >= 2
        ? 85
        : contactKinds === 1
          ? 65
          : 40;
  const uniqueRefs = [...new Set(references)];
  const sourceScore =
    uniqueRefs.length >= 2
      ? 100
      : uniqueRefs.length === 1
        ? 75
        : identified && contactKinds >= 2
          ? 85
          : identified && contactKinds === 1
            ? 50
            : 0;

  return {
    label,
    identified,
    explicitAuthor,
    identityScore,
    sourceScore,
    contactKinds,
    contacts: uniqueContacts,
    references: uniqueRefs,
  };
}

function scoreCrawlability(ctx: AuditContext): DimensionEval {
  const access = searchCrawlerAccess(ctx);
  const restrictions = googlePreviewRestrictions(ctx);
  const unknown = access.some((item) => item.status === "unknown");
  const effective = access.map((item) =>
    item.status === "blocked"
      ? 0
      : item.status === "unknown"
        ? 40
        : item.agent === "Googlebot" && restrictions.length > 0
          ? 0
          : 100,
  );
  const robotsScore = ctx.fetch.ok
    ? effective.reduce<number>((sum, v) => sum + v, 0) / access.length
    : 0;
  const statusScore = !ctx.fetch.ok
    ? 0
    : ctx.fetch.redirectChain.length > 2
      ? 60
      : 100;

  return {
    dimension: "crawlability",
    summary: `${access.filter((i) => i.status === "allowed").length}/${access.length} AI & search crawlers allowed; HTTP ${ctx.fetch.status ?? "error"}.`,
    signals: [
      rule("robots-ai", 0.8, robotsScore, {
        code: unknown ? "robots-unconfirmed" : "search-access-restricted",
        severity: unknown ? "minor" : "major",
        title: unknown
          ? "robots.txt policy could not be confirmed"
          : "AI or search crawler access is restricted",
        detail:
          "Evaluates the 5 search/citation crawlers against robots.txt plus meta/header indexing and snippet restrictions.",
        evidence: [
          ...access.map((item) => `${item.agent}: ${item.status}`),
          ...restrictions.map((item) => `Preview restriction: ${item}`),
        ],
        fixCode: unknown ? "verify-robots" : "unblock-ai-crawlers",
      }),
      rule("status", 0.2, statusScore, {
        code: !ctx.fetch.ok ? "fetch-failed" : "long-redirect-chain",
        severity: !ctx.fetch.ok ? "blocker" : "minor",
        title: !ctx.fetch.ok
          ? "Target URL could not be fetched"
          : "Long redirect chain before final HTML",
        detail: !ctx.fetch.ok
          ? `Fetch failed: ${ctx.fetch.error ?? "unknown error"}.`
          : `Followed ${ctx.fetch.redirectChain.length} redirects before reaching final URL.`,
        evidence: [
          `HTTP ${ctx.fetch.status ?? "unreachable"}`,
          ...ctx.fetch.redirectChain,
        ],
        fixCode: !ctx.fetch.ok ? "fix-availability" : "shorten-redirects",
      }),
    ],
  };
}

function scoreReadability(ctx: AuditContext): DimensionEval {
  const available = hasAnalyzableContent(ctx);
  const score = !ctx.fetch.ok
    ? 0
    : available
      ? 100
      : Math.min(60, (60 * ctx.page.textUnits) / MIN_READABLE_UNITS);

  return {
    dimension: "readability",
    summary: `${Math.round(ctx.page.textUnits)} readable word units extracted from initial HTML without JavaScript.`,
    signals: [
      rule("body-text", 1.0, score, {
        code: "insufficient-html-copy",
        severity: ctx.page.textUnits < 40 ? "blocker" : "minor",
        title: "Insufficient readable copy in initial HTML",
        detail:
          "AI crawlers generally read raw HTML without executing JavaScript. Provide at least 120 word units (or 40+ units with concrete, concise explanations).",
        evidence: [
          `Raw HTML copy: ${Math.round(ctx.page.textUnits)} word units`,
          `Inline/external script bytes: ${Math.round(ctx.page.scriptBytes / 1024)} KB`,
        ],
        fixCode: "server-render-content",
      }),
    ],
  };
}

function scoreStructure(ctx: AuditContext): DimensionEval {
  const quality = assessContent(ctx.page, ctx.purpose);
  const headings = ctx.page.headings.filter((item) => item.text);
  const primary =
    headings.find((item) => item.level === 1)?.text || ctx.page.title || "";
  const body =
    (ctx.page.contentBlocks.length
      ? ctx.page.contentBlocks
      : ctx.page.paragraphs
    ).join(" ") || ctx.page.text;
  const overlap = overlapRatio(primary, body);
  const jump = headings.some(
    (item, idx) => idx > 0 && item.level - headings[idx - 1].level > 1,
  );
  const headingScore =
    !ctx.page.textUnits || !primary
      ? 0
      : (!genericLabel(primary) && textUnits(primary).norm >= 3 ? 40 : 0) +
        (overlap >= 0.6 ? 40 : overlap >= 0.3 ? 20 : overlap > 0 ? 10 : 0) +
        (headings.length > 0 && !jump ? 20 : 0);

  const grouped = quality.unique.filter((v) => textUnits(v).norm <= 180).length;
  const textOrganization = quality.unique.length
    ? quality.depth * 0.7 + (30 * grouped) / quality.unique.length
    : 0;
  const organization =
    ctx.purpose.score === null
      ? textOrganization
      : (quality.interfaceSupported
          ? Math.max(80, textOrganization)
          : textOrganization) *
          0.6 +
        ctx.purpose.score * 0.4;

  return {
    dimension: "structure",
    summary: `${headings.length} headings and ${quality.developed.length} developed explanatory sections.`,
    signals: [
      rule("headings", 0.4, headingScore, {
        code: "unclear-topic-outline",
        severity: "minor",
        title: "Heading hierarchy or topic alignment needs cleanup",
        detail:
          "Checks that the primary heading/title matches the main body topic and that heading levels do not skip tiers.",
        evidence: [
          primary || "No primary heading or title found",
          `Topic overlap with body copy: ${Math.round(overlap * 100)}%`,
          `Heading outline: ${headings.map((h) => `h${h.level}`).join(" -> ") || "none"}`,
        ],
        fixCode: "fix-headings",
      }),
      rule("explanation", 0.6, organization, {
        code: "limited-explanations",
        severity: "major",
        title: "Insufficient developed explanatory sections",
        detail:
          "Evaluates substantive paragraph depth, readable passage chunking (<= 180 word units), and alignment with page purpose.",
        evidence: [
          `${quality.unique.length} unique blocks; ${quality.developed.length} developed (>=25 units); ${grouped} well-sized`,
          ...(ctx.purpose.score !== null
            ? [`Page purpose fit (${ctx.purpose.type}): ${ctx.purpose.score}/100`]
            : []),
        ],
        fixCode:
          ctx.purpose.type === "tool" ||
          (ctx.purpose.score !== null && ctx.purpose.score < 80)
            ? "clarify-purpose"
            : "expand-explanations",
      }),
    ],
  };
}

function scoreCitability(ctx: AuditContext): DimensionEval {
  const quality = assessContent(ctx.page, ctx.purpose);
  const passages = usablePassages(ctx);
  const passageScore = quality.interfaceSupported
    ? 80
    : quality.unique.length
      ? Math.min(
          quality.concise
            ? 90
            : passages.length === 1
              ? 60
              : passages.length === 2
                ? 80
                : 100,
          (100 * passages.length) / quality.unique.length,
        )
      : 0;

  return {
    dimension: "citability",
    summary: `${quality.detailed.length} concrete detail blocks, ${passages.length} standalone passages, ${Math.round(quality.repetition * 100)}% repetition.`,
    signals: [
      rule("details", 0.6, quality.specificity, {
        code: "limited-concrete-details",
        severity: "major",
        title: "Few concrete, verifiable details for AI citation",
        detail:
          "Looks for developed blocks (>=20 units) containing measurable data, scope, procedures, constraints, or concrete examples.",
        evidence: [
          `${quality.detailed.length}/${quality.unique.length} unique content blocks contain concrete detail cues`,
        ],
        fixCode: "add-facts",
      }),
      rule("passages", 0.25, passageScore, {
        code: "limited-passages",
        severity: "minor",
        title: "Few self-contained answer passages",
        detail:
          "Measures standalone paragraphs that avoid ambiguous demonstrative openers (e.g. 'This', 'It') and can be quoted verbatim.",
        evidence: [
          `${passages.length}/${quality.unique.length} blocks qualify as self-contained passages`,
        ],
        fixCode: "expand-explanations",
      }),
      rule("repetition", 0.15, quality.unique.length ? quality.diversity : 0, {
        code: "repeated-content",
        severity: "major",
        title: "Repetitive copy reduces information density",
        detail:
          "Compares normalized sentences within the page to detect repeated marketing boilerplate.",
        evidence: [
          `Intra-page sentence repetition: ${Math.round(quality.repetition * 100)}%`,
        ],
        fixCode: "remove-repetition",
      }),
    ],
  };
}

function scoreEntity(ctx: AuditContext): DimensionEval {
  const source = evaluateSourceEvidence(ctx);
  return {
    dimension: "entity",
    summary: `${source.identified ? "Publisher identity aligns with copy" : "Publisher identity unclear"}; ${source.references.length} external reference(s), ${source.contacts.length} contact/about link(s).`,
    signals: [
      rule("identity", 0.6, source.identityScore, {
        code: "unclear-publisher",
        severity: "minor",
        title: "Publisher or author identity signals are weak",
        detail:
          "Checks alignment between author/title identity, visible copy, and reachable About/Contact links.",
        evidence: [
          source.label || "No author or page title identified",
          `Explicit author match: ${source.explicitAuthor ? "yes" : "no"}; contact channels: ${source.contactKinds}`,
        ],
        fixCode: "identify-publisher",
      }),
      rule("sources", 0.4, source.sourceScore, {
        code: "limited-traceability",
        severity: "minor",
        title: "Limited primary sources or provenance links",
        detail:
          "Checks for cited external references or verifiable About and Contact provenance links.",
        evidence: [
          `${source.references.length} external citation(s); ${source.contacts.length} contact/about link(s)`,
        ],
        fixCode: "add-sources",
      }),
    ],
  };
}

function distribute(total: number, count: number): number[] {
  if (count <= 0) return [];
  const values: number[] = [];
  let remaining = total;
  for (let i = 0; i < count; i += 1) {
    if (i === count - 1) {
      values.push(roundOne(remaining));
      break;
    }
    const share = roundOne(total / count);
    values.push(share);
    remaining -= share;
  }
  return values;
}

function findingId(
  dimension: GeoDimensionId,
  code: string,
  used: Set<string>,
): string {
  const base = `${dimension}.${code}`;
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let suffix = 2;
  while (used.has(`${base}#${suffix}`)) suffix += 1;
  const unique = `${base}#${suffix}`;
  used.add(unique);
  return unique;
}

function priorityForLift(expectedLift: number): AuditPriority {
  if (expectedLift >= 8) return "P1";
  if (expectedLift >= 3) return "P2";
  return "P3";
}

interface GateHit {
  code: string;
  cap: number;
  dimension: GeoDimensionId;
  title: string;
  detail: string;
  evidence: string[];
  fixCode: string;
}

function detectGates(
  ctx: AuditContext,
  dimensions: Record<GeoDimensionId, GeoDimensionScore>,
): GateHit[] {
  const hits: GateHit[] = [];
  if (!ctx.fetch.ok) {
    hits.push({
      code: "gate-fetch-failed",
      cap: GATE_CAPS.fetchFailed,
      dimension: "crawlability",
      title: "Page could not be fetched",
      detail: `Fetching the target URL failed: ${ctx.fetch.error ?? "unknown error"}.`,
      evidence: [ctx.fetch.status === null ? "No HTTP response" : `HTTP ${ctx.fetch.status}`],
      fixCode: "fix-availability",
    });
    return hits;
  }

  const search = searchCrawlerAccess(ctx);
  if (search.every((item) => item.status === "blocked")) {
    hits.push({
      code: "gate-blocked-all",
      cap: GATE_CAPS.blockedAll,
      dimension: "crawlability",
      title: "All core AI & search crawlers are blocked in robots.txt",
      detail:
        "Every evaluated AI and search crawler is disallowed for this path in robots.txt (score capped at 20).",
      evidence: search.map((c) => `${c.agent} blocked on this path`),
      fixCode: "unblock-ai-crawlers",
    });
  }

  if (!hasAnalyzableContent(ctx)) {
    hits.push({
      code: "gate-empty-body",
      cap: GATE_CAPS.emptyBody,
      dimension: "readability",
      title: "Insufficient readable HTML copy for AI indexing",
      detail: `Only ${Math.round(ctx.page.textUnits)} word units found in raw HTML before JavaScript (score capped at 20).`,
      evidence: [`Raw HTML text: ${Math.round(ctx.page.textUnits)} word units`],
      fixCode: "server-render-content",
    });
  }

  const quality = assessContent(ctx.page, ctx.purpose);
  const h1 = ctx.page.headings.find((item) => item.level === 1)?.text ?? "";
  if (
    /^(?:coming soon|under construction|即將上線|建設中|網站維護中)$/i.test(
      h1.trim(),
    ) &&
    quality.developed.length <= 1 &&
    quality.detailed.length === 0
  ) {
    hits.push({
      code: "gate-placeholder",
      cap: 20,
      dimension: "citability",
      title: "Placeholder page without substantive copy",
      detail: "Primary heading indicates a placeholder/under-construction page (score capped at 20).",
      evidence: [h1],
      fixCode: "expand-explanations",
    });
  }

  for (const limit of contentCaps(quality)) {
    hits.push({
      code: limit.aspect === "repetition" ? "gate-repetition" : `gate-${limit.code}`,
      cap: limit.cap,
      dimension: limit.aspect === "depth" ? "structure" : "citability",
      title:
        limit.aspect === "repetition"
          ? "Repeated copy caps GEO score"
          : limit.aspect === "depth"
            ? "Limited explanatory depth caps GEO score"
            : "Missing concrete details caps GEO score",
      detail: limit.reason,
      evidence: [
        `${quality.developed.length} developed blocks; ${quality.detailed.length} concrete blocks; ${Math.round(quality.repetition * 100)}% repetition`,
      ],
      fixCode:
        limit.aspect === "repetition"
          ? "remove-repetition"
          : limit.aspect === "depth"
            ? "expand-explanations"
            : "add-facts",
    });
  }

  const pLimit = purposeCap(ctx.purpose);
  if (pLimit) {
    hits.push({
      ...pLimit,
      dimension: "structure",
      title: "Page-purpose alignment caps GEO score",
      detail: pLimit.reason,
      evidence: ctx.purpose.criteria.map((c) => `${c.label}: ${c.found ? "ok" : "missing"}`),
      fixCode: "clarify-purpose",
    });
  }

  const citCap = readinessCap(dimensions.citability.score);
  if (citCap !== null) {
    hits.push({
      code: "gate-citability-readiness",
      cap: citCap,
      dimension: "citability",
      title: "Citability & answer material caps overall GEO grade",
      detail: `Citability scored ${dimensions.citability.score}/100; technical markup cannot compensate for thin citable content (cap ${citCap}).`,
      evidence: [`Citability: ${dimensions.citability.score}/100`],
      fixCode: "add-facts",
    });
  }

  for (const dim of ["crawlability", "structure", "entity"] as const) {
    const sc = dimensions[dim].score;
    const cap = sc < 60 ? 69 : sc < 85 ? 89 : null;
    if (cap === null) continue;
    hits.push({
      code: `gate-critical-${dim}`,
      cap,
      dimension: dim,
      title: `${GEO_DIMENSION_LABELS[dim]} caps overall GEO score`,
      detail: `${GEO_DIMENSION_LABELS[dim]} scored ${sc}/100 (below ${sc < 60 ? 60 : 85} threshold; cap ${cap}).`,
      evidence: [dimensions[dim].summary],
      fixCode:
        dim === "crawlability"
          ? "verify-robots"
          : dim === "structure"
            ? "expand-explanations"
            : "identify-publisher",
    });
  }

  return hits;
}

const SEVERITY_ORDER: Record<AuditSeverity, number> = {
  blocker: 0,
  major: 1,
  minor: 2,
  info: 3,
};

export function scoreGeo(ctx: AuditContext): GeoReport {
  const evals = [
    scoreCrawlability(ctx),
    scoreReadability(ctx),
    scoreStructure(ctx),
    scoreCitability(ctx),
    scoreEntity(ctx),
  ];

  const usedIds = new Set<string>();
  const fixCodeById = new Map<string, string>();
  const dimensions = {} as Record<GeoDimensionId, GeoDimensionScore>;
  const findings: AuditFinding[] = [];
  const signals: GeoSignalScore[] = [];
  let rawScore = 0;

  for (const ev of evals) {
    const dimWeight = GEO_DIMENSION_WEIGHTS[ev.dimension];
    const weighted = ev.signals.reduce((sum, s) => sum + s.weight * s.score, 0);
    const dimScore = roundOne(clampScore(weighted));
    rawScore += dimWeight * dimScore;

    const dimFindings: AuditFinding[] = [];
    for (const sig of ev.signals) {
      signals.push({
        dimension: ev.dimension,
        code: sig.code,
        score: roundOne(sig.score),
        weight: sig.weight,
        points: roundOne(dimWeight * sig.weight * sig.score),
        availablePoints: roundOne(dimWeight * sig.weight * 100),
        evidence: sig.evidence,
      });

      const loss = dimWeight * sig.weight * (100 - sig.score);
      const shares = distribute(loss, sig.findings.length);
      sig.findings.forEach((draft, idx) => {
        const id = findingId(ev.dimension, draft.code, usedIds);
        fixCodeById.set(id, draft.fixCode);
        dimFindings.push({
          id,
          dimension: ev.dimension,
          signalCode: sig.code,
          code: draft.code,
          severity: draft.severity,
          title: draft.title,
          detail: draft.detail,
          evidence: draft.evidence,
          pointsLost: shares[idx],
        });
      });
    }

    dimensions[ev.dimension] = {
      id: ev.dimension,
      label: GEO_DIMENSION_LABELS[ev.dimension],
      score: dimScore,
      weight: dimWeight,
      summary: ev.summary,
      findingIds: dimFindings.map((f) => f.id),
    };
    findings.push(...dimFindings);
  }

  rawScore = roundOne(clampScore(rawScore));
  const gates = detectGates(ctx, dimensions);
  const score = roundOne(
    gates.reduce((current, gate) => Math.min(current, gate.cap), rawScore),
  );

  const activeCaps = gates
    .filter((g) => g.cap < rawScore)
    .sort((a, b) => a.cap - b.cap);

  const binding = activeCaps[0];
  if (binding) {
    const id = findingId(binding.dimension, binding.code, usedIds);
    findings.push({
      id,
      dimension: binding.dimension,
      signalCode: "gate",
      code: binding.code,
      severity: "blocker",
      title: binding.title,
      detail: binding.detail,
      evidence: binding.evidence,
      pointsLost: roundOne(Math.max(0, rawScore - score)),
    });
    dimensions[binding.dimension].findingIds.push(id);
    fixCodeById.set(id, binding.fixCode);
  }

  const sortedFindings = [...findings].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      b.pointsLost - a.pointsLost ||
      GEO_DIMENSION_IDS.indexOf(a.dimension) -
        GEO_DIMENSION_IDS.indexOf(b.dimension) ||
      a.id.localeCompare(b.id),
  );

  const grouped = new Map<string, AuditFinding[]>();
  for (const f of sortedFindings) {
    const fixCode = fixCodeById.get(f.id);
    if (!fixCode || !FIX_META[fixCode]) continue;
    grouped.set(fixCode, [...(grouped.get(fixCode) ?? []), f]);
  }

  const fixes: AuditFix[] = [...grouped.entries()]
    .map(([fixCode, group]) => {
      const meta = FIX_META[fixCode];
      const expectedLift = roundOne(
        group.reduce((sum, f) => sum + f.pointsLost, 0) * meta.recovery,
      );
      const dominantDim = [...group]
        .map((f) => f.dimension)
        .sort(
          (a, b) =>
            GEO_DIMENSION_WEIGHTS[b] - GEO_DIMENSION_WEIGHTS[a] ||
            a.localeCompare(b),
        )[0];
      return {
        id: `fix.${fixCode}`,
        dimension: dominantDim,
        priority: priorityForLift(expectedLift),
        title: meta.title,
        action: meta.action,
        snippet: meta.snippet,
        expectedLift,
        effort: meta.effort,
        findingIds: group.map((f) => f.id),
      };
    })
    .filter((fix) => fix.expectedLift >= 0.5)
    .sort(
      (a, b) =>
        b.expectedLift / EFFORT_COST[b.effort] -
          a.expectedLift / EFFORT_COST[a.effort] ||
        GEO_DIMENSION_WEIGHTS[b.dimension] -
          GEO_DIMENSION_WEIGHTS[a.dimension] ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 8);

  return {
    version: GEO_RULES_VERSION,
    score,
    rawScore,
    grade: gradeForScore(score),
    purpose: ctx.purpose,
    dimensions,
    caps: activeCaps.map((g) => ({
      code: g.code,
      maxScore: g.cap,
      reason: g.detail,
    })),
    findings: sortedFindings,
    fixes,
    signals,
  };
}
