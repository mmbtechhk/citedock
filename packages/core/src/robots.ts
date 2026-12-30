export const CORE_SEARCH_CRAWLERS = [
  "OAI-SearchBot",
  "Claude-SearchBot",
  "PerplexityBot",
  "Googlebot",
  "Bingbot",
] as const;

export interface RobotsResult {
  present: boolean;
  /** Core AI/search crawlers blocked on the audited path by robots.txt. */
  blocked: string[];
  sitemaps: string[];
}

interface Directive {
  field: string;
  value: string;
}

function directivesOf(text: string): Directive[] {
  const cleaned = text.replace(/^\uFEFF/, "");
  const directives: Directive[] = [];
  for (const raw of cleaned.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (line === "") continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    directives.push({
      field: line.slice(0, colon).trim().toLowerCase(),
      value: line.slice(colon + 1).trim(),
    });
  }
  return directives;
}

function sitemapsOf(directives: Directive[]): string[] {
  return directives
    .filter((directive) => directive.field === "sitemap" && directive.value !== "")
    .map((directive) => directive.value);
}

/**
 * Evaluates RFC 9309 robots.txt rules for a given crawler token and path.
 * Returns true if the winning rule explicitly disallows the path.
 */
export function crawlerBlocked(
  text: string | null,
  agent: string,
  path = "/",
): boolean {
  if (text === null) return false;
  const targetPath = path.startsWith("/") ? path : `/${path}`;
  const groups: {
    agents: string[];
    rules: { allow: boolean; path: string }[];
  }[] = [];
  let group: (typeof groups)[number] | undefined;
  let hasRules = false;

  for (const { field, value } of directivesOf(text)) {
    if (field === "user-agent") {
      if (!group || hasRules) {
        group = { agents: [], rules: [] };
        groups.push(group);
        hasRules = false;
      }
      if (value) group.agents.push(value.toLowerCase());
    } else if (group && (field === "allow" || field === "disallow")) {
      hasRules = true;
      if (value.startsWith("/")) {
        group.rules.push({ allow: field === "allow", path: value });
      }
    } else if (
      group &&
      (field === "crawl-delay" ||
        field === "content-signal" ||
        field === "content-usage")
    ) {
      hasRules = true;
    }
  }

  const lowerAgent = agent.toLowerCase();
  const ranked = groups.map((item) => ({
    ...item,
    specificity: Math.max(
      -1,
      ...item.agents.map((value) =>
        value === "*"
          ? 0
          : value && (lowerAgent === value || lowerAgent.includes(value))
            ? value.length
            : -1,
      ),
    ),
  }));

  const best = Math.max(-1, ...ranked.map((item) => item.specificity));
  if (best < 0) return false;

  const matches = ranked
    .filter((item) => item.specificity === best)
    .flatMap((item) => item.rules)
    .filter((rule) => {
      const end = rule.path.endsWith("$");
      const pattern = (end ? rule.path.slice(0, -1) : rule.path)
        .split("*")
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*");
      return new RegExp(`^${pattern}${end ? "$" : ""}`).test(targetPath);
    })
    .sort(
      (a, b) =>
        b.path.replace(/[*$]/g, "").length - a.path.replace(/[*$]/g, "").length ||
        b.path.length - a.path.length ||
        Number(b.allow) - Number(a.allow),
    );

  return matches.length > 0 && !matches[0].allow;
}

export function parseRobots(text: string | null, path = "/"): RobotsResult {
  if (text === null) return { present: false, blocked: [], sitemaps: [] };
  const directives = directivesOf(text);
  return {
    present: true,
    blocked: CORE_SEARCH_CRAWLERS.filter((crawler) =>
      crawlerBlocked(text, crawler, path),
    ),
    sitemaps: sitemapsOf(directives),
  };
}
