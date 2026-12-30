import {
  isRequestedPurpose,
  SITE_AUDIT_DEFAULT_PAGES,
  SITE_AUDIT_MAX_PAGES,
  SITE_AUDIT_MIN_PAGES,
  type PsiStrategy,
  type RequestedPurpose,
  type RobotsPolicyPreset,
} from "@citedock/core";

export const CLI_VERSION = "0.1.0";

export type CliCommandName = "check" | "compare" | "site" | "fix-kit";
export type OutputFormat = "terminal" | "json" | "markdown";

export interface CheckCommand {
  kind: "check";
  url: string;
  format: OutputFormat;
  minGeo?: number;
  minSeo?: number;
  cwv: boolean;
  strategy: PsiStrategy;
  renderGap: boolean;
  purpose: RequestedPurpose;
  timeoutMs?: number;
}

export interface CompareCommand {
  kind: "compare";
  yourUrl: string;
  competitorUrl: string;
  format: OutputFormat;
  purpose: RequestedPurpose;
  timeoutMs?: number;
}

export interface SiteCommand {
  kind: "site";
  url: string;
  maxPages: number;
  format: OutputFormat;
  minGeo?: number;
  minSeo?: number;
  purpose: RequestedPurpose;
  timeoutMs?: number;
}

export interface FixKitCommand {
  kind: "fix-kit";
  url: string;
  outDir?: string;
  robotsPreset: RobotsPolicyPreset;
  format: OutputFormat;
  purpose: RequestedPurpose;
  timeoutMs?: number;
}

export interface HelpCommand {
  kind: "help";
  topic?: CliCommandName;
}

export interface VersionCommand {
  kind: "version";
}

export type ParsedCommand =
  | CheckCommand
  | CompareCommand
  | SiteCommand
  | FixKitCommand
  | HelpCommand
  | VersionCommand;

export class CliUsageError extends Error {
  readonly topic?: CliCommandName;

  constructor(message: string, topic?: CliCommandName) {
    super(message);
    this.name = "CliUsageError";
    this.topic = topic;
  }
}

function isCommandName(value: string): value is CliCommandName {
  return (
    value === "check" ||
    value === "compare" ||
    value === "site" ||
    value === "fix-kit"
  );
}

function parseScoreThreshold(
  flag: string,
  raw: string,
  topic: CliCommandName,
): number {
  if (!/^\d+(?:\.\d+)?$/.test(raw.trim())) {
    throw new CliUsageError(
      `Invalid value for ${flag}: "${raw}" (expected a number between 0 and 100)`,
      topic,
    );
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new CliUsageError(
      `Invalid value for ${flag}: "${raw}" (must be between 0 and 100)`,
      topic,
    );
  }
  return num;
}

function parsePositiveInt(
  flag: string,
  raw: string,
  min: number,
  max: number,
  topic: CliCommandName,
): number {
  if (!/^\d+$/.test(raw.trim())) {
    throw new CliUsageError(
      `Invalid value for ${flag}: "${raw}" (expected an integer between ${min} and ${max})`,
      topic,
    );
  }
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new CliUsageError(
      `Invalid value for ${flag}: "${raw}" (must be between ${min} and ${max})`,
      topic,
    );
  }
  return num;
}

function parsePurpose(
  raw: string,
  topic: CliCommandName,
): RequestedPurpose {
  const normalized = raw.trim().toLowerCase();
  if (!isRequestedPurpose(normalized)) {
    throw new CliUsageError(
      `Invalid value for --purpose: "${raw}" (expected auto, brand, product, article, or tool)`,
      topic,
    );
  }
  return normalized;
}

function parseStrategy(raw: string, topic: CliCommandName): PsiStrategy {
  const normalized = raw.trim().toLowerCase();
  if (normalized !== "mobile" && normalized !== "desktop") {
    throw new CliUsageError(
      `Invalid value for --strategy: "${raw}" (expected mobile or desktop)`,
      topic,
    );
  }
  return normalized;
}

function parseRobotsPreset(
  raw: string,
  topic: CliCommandName,
): RobotsPolicyPreset {
  const normalized = raw.trim().toLowerCase();
  if (normalized !== "search_only" && normalized !== "allow_all") {
    throw new CliUsageError(
      `Invalid value for --robots-preset: "${raw}" (expected search_only or allow_all)`,
      topic,
    );
  }
  return normalized;
}

interface RawOptionParse {
  positionals: string[];
  flags: Map<string, string | true>;
  helpRequested: boolean;
}

function scanCommandTokens(
  tokens: readonly string[],
  valueFlags: ReadonlySet<string>,
  boolFlags: ReadonlySet<string>,
  topic: CliCommandName,
): RawOptionParse {
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();
  let helpRequested = false;
  let endOfFlags = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (endOfFlags) {
      positionals.push(token);
      continue;
    }
    if (token === "--") {
      endOfFlags = true;
      continue;
    }
    if (token === "-h" || token === "--help") {
      helpRequested = true;
      continue;
    }
    if (!token.startsWith("-") || token === "-") {
      positionals.push(token);
      continue;
    }

    const eqIdx = token.indexOf("=");
    const flagName = eqIdx >= 0 ? token.slice(0, eqIdx) : token;
    const inlineValue = eqIdx >= 0 ? token.slice(eqIdx + 1) : undefined;

    if (boolFlags.has(flagName)) {
      if (inlineValue !== undefined) {
        throw new CliUsageError(
          `Flag ${flagName} does not accept a value`,
          topic,
        );
      }
      flags.set(flagName, true);
      continue;
    }

    if (valueFlags.has(flagName)) {
      let value = inlineValue;
      if (value === undefined) {
        if (i + 1 >= tokens.length) {
          throw new CliUsageError(`Missing value for ${flagName}`, topic);
        }
        i += 1;
        value = tokens[i];
      }
      if (value === "" || (inlineValue === undefined && value.startsWith("-"))) {
        throw new CliUsageError(`Missing value for ${flagName}`, topic);
      }
      flags.set(flagName, value);
      continue;
    }

    throw new CliUsageError(`Unknown option "${flagName}" for "${topic}"`, topic);
  }

  return { positionals, flags, helpRequested };
}

function resolveOutputFormat(
  flags: Map<string, string | true>,
  topic: CliCommandName,
): OutputFormat {
  const hasJson = flags.has("--json");
  const hasMarkdown = flags.has("--markdown");
  if (hasJson && hasMarkdown) {
    throw new CliUsageError(
      "Options --json and --markdown are mutually exclusive",
      topic,
    );
  }
  if (hasJson) return "json";
  if (hasMarkdown) return "markdown";
  return "terminal";
}

export function parseCliArgs(argv: readonly string[]): ParsedCommand {
  if (argv.length === 0) {
    return { kind: "help" };
  }

  const first = argv[0];
  if (first === "-h" || first === "--help" || first === "help") {
    const maybeTopic = argv[1];
    if (maybeTopic && isCommandName(maybeTopic)) {
      return { kind: "help", topic: maybeTopic };
    }
    return { kind: "help" };
  }

  if (first === "-v" || first === "--version") {
    return { kind: "version" };
  }

  if (!isCommandName(first)) {
    throw new CliUsageError(
      `Unknown command "${first}". Expected one of: check, compare, site, fix-kit.`,
    );
  }

  const rest = argv.slice(1);

  if (first === "check") {
    const parsed = scanCommandTokens(
      rest,
      new Set(["--min-geo", "--min-seo", "--strategy", "--purpose", "--timeout"]),
      new Set(["--json", "--markdown", "--cwv", "--render-gap"]),
      "check",
    );
    if (parsed.helpRequested) return { kind: "help", topic: "check" };
    if (parsed.positionals.length === 0) {
      throw new CliUsageError("Missing required <url> argument", "check");
    }
    if (parsed.positionals.length > 1) {
      throw new CliUsageError(
        `Unexpected extra argument "${parsed.positionals[1]}"`,
        "check",
      );
    }

    const format = resolveOutputFormat(parsed.flags, "check");
    const minGeoRaw = parsed.flags.get("--min-geo");
    const minSeoRaw = parsed.flags.get("--min-seo");
    const strategyRaw = parsed.flags.get("--strategy");
    const purposeRaw = parsed.flags.get("--purpose");
    const timeoutRaw = parsed.flags.get("--timeout");

    return {
      kind: "check",
      url: parsed.positionals[0],
      format,
      minGeo:
        typeof minGeoRaw === "string"
          ? parseScoreThreshold("--min-geo", minGeoRaw, "check")
          : undefined,
      minSeo:
        typeof minSeoRaw === "string"
          ? parseScoreThreshold("--min-seo", minSeoRaw, "check")
          : undefined,
      cwv: parsed.flags.has("--cwv"),
      strategy:
        typeof strategyRaw === "string"
          ? parseStrategy(strategyRaw, "check")
          : "mobile",
      renderGap: parsed.flags.has("--render-gap"),
      purpose:
        typeof purposeRaw === "string"
          ? parsePurpose(purposeRaw, "check")
          : "auto",
      timeoutMs:
        typeof timeoutRaw === "string"
          ? parsePositiveInt("--timeout", timeoutRaw, 1000, 120_000, "check")
          : undefined,
    };
  }

  if (first === "compare") {
    const parsed = scanCommandTokens(
      rest,
      new Set(["--purpose", "--timeout"]),
      new Set(["--json", "--markdown"]),
      "compare",
    );
    if (parsed.helpRequested) return { kind: "help", topic: "compare" };
    if (parsed.positionals.length < 2) {
      throw new CliUsageError(
        "Missing required <your-url> and <competitor-url> arguments",
        "compare",
      );
    }
    if (parsed.positionals.length > 2) {
      throw new CliUsageError(
        `Unexpected extra argument "${parsed.positionals[2]}"`,
        "compare",
      );
    }

    const format = resolveOutputFormat(parsed.flags, "compare");
    const purposeRaw = parsed.flags.get("--purpose");
    const timeoutRaw = parsed.flags.get("--timeout");

    return {
      kind: "compare",
      yourUrl: parsed.positionals[0],
      competitorUrl: parsed.positionals[1],
      format,
      purpose:
        typeof purposeRaw === "string"
          ? parsePurpose(purposeRaw, "compare")
          : "auto",
      timeoutMs:
        typeof timeoutRaw === "string"
          ? parsePositiveInt("--timeout", timeoutRaw, 1000, 120_000, "compare")
          : undefined,
    };
  }

  if (first === "site") {
    const parsed = scanCommandTokens(
      rest,
      new Set(["--max-pages", "--min-geo", "--min-seo", "--purpose", "--timeout"]),
      new Set(["--json", "--markdown"]),
      "site",
    );
    if (parsed.helpRequested) return { kind: "help", topic: "site" };
    if (parsed.positionals.length === 0) {
      throw new CliUsageError("Missing required <url> argument", "site");
    }
    if (parsed.positionals.length > 1) {
      throw new CliUsageError(
        `Unexpected extra argument "${parsed.positionals[1]}"`,
        "site",
      );
    }

    const format = resolveOutputFormat(parsed.flags, "site");
    const maxPagesRaw = parsed.flags.get("--max-pages");
    const minGeoRaw = parsed.flags.get("--min-geo");
    const minSeoRaw = parsed.flags.get("--min-seo");
    const purposeRaw = parsed.flags.get("--purpose");
    const timeoutRaw = parsed.flags.get("--timeout");

    return {
      kind: "site",
      url: parsed.positionals[0],
      maxPages:
        typeof maxPagesRaw === "string"
          ? parsePositiveInt(
              "--max-pages",
              maxPagesRaw,
              SITE_AUDIT_MIN_PAGES,
              SITE_AUDIT_MAX_PAGES,
              "site",
            )
          : SITE_AUDIT_DEFAULT_PAGES,
      format,
      minGeo:
        typeof minGeoRaw === "string"
          ? parseScoreThreshold("--min-geo", minGeoRaw, "site")
          : undefined,
      minSeo:
        typeof minSeoRaw === "string"
          ? parseScoreThreshold("--min-seo", minSeoRaw, "site")
          : undefined,
      purpose:
        typeof purposeRaw === "string"
          ? parsePurpose(purposeRaw, "site")
          : "auto",
      timeoutMs:
        typeof timeoutRaw === "string"
          ? parsePositiveInt("--timeout", timeoutRaw, 1000, 120_000, "site")
          : undefined,
    };
  }

  // fix-kit
  const parsed = scanCommandTokens(
    rest,
    new Set(["--out", "--robots-preset", "--purpose", "--timeout"]),
    new Set(["--json", "--markdown"]),
    "fix-kit",
  );
  if (parsed.helpRequested) return { kind: "help", topic: "fix-kit" };
  if (parsed.positionals.length === 0) {
    throw new CliUsageError("Missing required <url> argument", "fix-kit");
  }
  if (parsed.positionals.length > 1) {
    throw new CliUsageError(
      `Unexpected extra argument "${parsed.positionals[1]}"`,
      "fix-kit",
    );
  }

  const format = resolveOutputFormat(parsed.flags, "fix-kit");
  const outRaw = parsed.flags.get("--out");
  const presetRaw = parsed.flags.get("--robots-preset");
  const purposeRaw = parsed.flags.get("--purpose");
  const timeoutRaw = parsed.flags.get("--timeout");

  return {
    kind: "fix-kit",
    url: parsed.positionals[0],
    outDir: typeof outRaw === "string" ? outRaw : undefined,
    robotsPreset:
      typeof presetRaw === "string"
        ? parseRobotsPreset(presetRaw, "fix-kit")
        : "search_only",
    format,
    purpose:
      typeof purposeRaw === "string"
        ? parsePurpose(purposeRaw, "fix-kit")
        : "auto",
    timeoutMs:
      typeof timeoutRaw === "string"
        ? parsePositiveInt("--timeout", timeoutRaw, 1000, 120_000, "fix-kit")
        : undefined,
  };
}

export function renderHelp(topic?: CliCommandName): string {
  if (topic === "check") {
    return [
      "Usage: citedock check <url> [options]",
      "",
      "Run a full deterministic ($0 LLM) 2027 SEO + GEO audit on a public URL.",
      "",
      "Options:",
      "  --json                        Output machine-readable JSON",
      "  --markdown                    Output GitHub-Flavored Markdown report",
      "  --min-geo <0-100>             Fail with exit code 1 if GEO score is below threshold",
      "  --min-seo <0-100>             Fail with exit code 1 if SEO score is below threshold",
      "  --cwv                         Include Google PageSpeed Insights v5 + CrUX CWV",
      "  --strategy <mobile|desktop>   PageSpeed Insights strategy (default: mobile)",
      "  --render-gap                  Run Raw HTML vs JS-rendered DOM blind-spot check",
      "  --purpose <type>              auto | brand | product | article | tool (default: auto)",
      "  --timeout <ms>                HTTP request timeout in ms (1000-120000)",
      "  -h, --help                    Show this help message",
      "",
      "Exit codes:",
      "  0  Audit completed and all thresholds passed",
      "  1  CI threshold gate failed (--min-geo / --min-seo)",
      "  2  Usage, SSRF validation, or network error",
    ].join("\n");
  }

  if (topic === "compare") {
    return [
      "Usage: citedock compare <your-url> <competitor-url> [options]",
      "",
      "Run a head-to-head GEO + SEO + 2027 AI readiness battlecard comparison.",
      "",
      "Options:",
      "  --json                        Output machine-readable JSON",
      "  --markdown                    Output GitHub-Flavored Markdown battlecard",
      "  --purpose <type>              auto | brand | product | article | tool (default: auto)",
      "  --timeout <ms>                HTTP request timeout in ms (1000-120000)",
      "  -h, --help                    Show this help message",
    ].join("\n");
  }

  if (topic === "site") {
    return [
      "Usage: citedock site <url> [options]",
      "",
      "Crawl a bounded set of same-origin pages and detect cross-page SEO + GEO conflicts.",
      "",
      "Options:",
      "  --max-pages <1-10>            Maximum pages to crawl (default: 5)",
      "  --json                        Output machine-readable JSON",
      "  --markdown                    Output GitHub-Flavored Markdown report",
      "  --min-geo <0-100>             Fail with exit code 1 if site avg GEO is below threshold",
      "  --min-seo <0-100>             Fail with exit code 1 if site avg SEO is below threshold",
      "  --purpose <type>              auto | brand | product | article | tool (default: auto)",
      "  --timeout <ms>                HTTP request timeout in ms (1000-120000)",
      "  -h, --help                    Show this help message",
    ].join("\n");
  }

  if (topic === "fix-kit") {
    return [
      "Usage: citedock fix-kit <url> [options]",
      "",
      "Generate ready-to-deploy llms.txt, robots.txt, schema.jsonld, and meta-head.html.",
      "",
      "Options:",
      "  --out <dir>                   Write generated artifacts to directory instead of stdout",
      "  --robots-preset <preset>      search_only | allow_all (default: search_only)",
      "  --json                        Output machine-readable JSON",
      "  --markdown                    Output GitHub-Flavored Markdown bundle",
      "  --purpose <type>              auto | brand | product | article | tool (default: auto)",
      "  --timeout <ms>                HTTP request timeout in ms (1000-120000)",
      "  -h, --help                    Show this help message",
    ].join("\n");
  }

  return [
    `CiteDock CLI v${CLI_VERSION} — Open-source 2027 SEO + GEO Audit Toolkit`,
    "",
    "Usage:",
    "  citedock <command> [arguments] [options]",
    "",
    "Commands:",
    "  check <url>                         Full 2027 SEO + GEO audit (+ optional --cwv & --render-gap)",
    "  compare <your-url> <competitor-url> Head-to-head GEO/SEO battlecard & top 3 overtake actions",
    "  site <url>                          Bounded multi-page site crawl & cross-page conflict audit",
    "  fix-kit <url>                       Generate llms.txt, robots.txt, schema.jsonld & meta-head.html",
    "",
    "Global Options:",
    "  -h, --help                          Show help (use `citedock <command> --help` for details)",
    "  -v, --version                       Print version",
    "",
    "Examples:",
    "  citedock check https://example.com --min-geo 75 --min-seo 80",
    "  citedock check https://example.com --cwv --render-gap --json",
    "  citedock compare https://example.com https://competitor.example",
    "  citedock site https://example.com --max-pages 5 --markdown",
    "  citedock fix-kit https://example.com --out ./citedock-fixes --robots-preset search_only",
  ].join("\n");
}
