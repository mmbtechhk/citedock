import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  auditSite,
  auditUrl,
  compareUrls,
  fetchPageSpeedCwv,
  PsiUrlBlockedError,
  SsrfBlockedError,
  type AuditReport,
  type ComparisonReport,
  type FetchLike,
  type PageSpeedCwvReport,
  type RenderGapReport,
  type SiteAuditReport,
} from "@citedock/core";
import {
  analyzeRenderGapNode,
  createNodeSafeFetch,
  resolvePublicHost,
} from "@citedock/core/node";
import {
  CLI_VERSION,
  CliUsageError,
  parseCliArgs,
  renderHelp,
} from "./args.js";
import {
  buildFixKitFiles,
  formatCheckMarkdown,
  formatCheckTerminal,
  formatCompareMarkdown,
  formatCompareTerminal,
  formatFixKitMarkdown,
  formatFixKitTerminal,
  formatSiteMarkdown,
  formatSiteTerminal,
  shouldUseColor,
  type GeneratedFixFile,
  type ThresholdEvaluation,
} from "./format.js";

export interface CliIo {
  stdout: (chunk: string) => void;
  stderr: (chunk: string) => void;
  env?: Record<string, string | undefined>;
  isTTY?: boolean;
}

export interface CliDependencies {
  io?: CliIo;
  fetcher?: FetchLike;
  psiFetcher?: FetchLike;
  resolveHost?: (hostname: string) => Promise<unknown>;
  auditUrlFn?: typeof auditUrl;
  compareUrlsFn?: typeof compareUrls;
  auditSiteFn?: typeof auditSite;
  fetchCwvFn?: typeof fetchPageSpeedCwv;
  renderGapFn?: typeof analyzeRenderGapNode;
}

export const EXIT_OK = 0;
export const EXIT_THRESHOLD_FAILED = 1;
export const EXIT_ERROR = 2;

export function evaluateThresholds(
  actualGeo: number,
  actualSeo: number,
  minGeo?: number,
  minSeo?: number,
): ThresholdEvaluation | undefined {
  if (minGeo === undefined && minSeo === undefined) return undefined;
  const failures: string[] = [];
  if (minGeo !== undefined && actualGeo < minGeo) {
    failures.push(`GEO score ${actualGeo.toFixed(1)} is below --min-geo ${minGeo}`);
  }
  if (minSeo !== undefined && actualSeo < minSeo) {
    failures.push(`SEO score ${actualSeo.toFixed(1)} is below --min-seo ${minSeo}`);
  }
  return {
    passed: failures.length === 0,
    minGeo,
    minSeo,
    actualGeo,
    actualSeo,
    failures,
  };
}

function defaultIo(): CliIo {
  return {
    stdout: (chunk) => {
      process.stdout.write(chunk);
    },
    stderr: (chunk) => {
      process.stderr.write(chunk);
    },
    env: process.env,
    isTTY: Boolean(process.stdout.isTTY),
  };
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof SsrfBlockedError || err instanceof PsiUrlBlockedError) {
    return `Blocked URL (SSRF protection): ${err.message}`;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

export async function runCli(
  argv: readonly string[],
  deps: CliDependencies = {},
): Promise<number> {
  const io = deps.io ?? defaultIo();
  const color = shouldUseColor(io.env ?? process.env, io.isTTY ?? false);

  let parsed;
  try {
    parsed = parseCliArgs(argv);
  } catch (err) {
    if (err instanceof CliUsageError) {
      io.stderr(`Error: ${err.message}\n\n${renderHelp(err.topic)}\n`);
      return EXIT_ERROR;
    }
    io.stderr(`Error: ${formatErrorMessage(err)}\n`);
    return EXIT_ERROR;
  }

  if (parsed.kind === "help") {
    io.stdout(`${renderHelp(parsed.topic)}\n`);
    return EXIT_OK;
  }

  if (parsed.kind === "version") {
    io.stdout(`${CLI_VERSION}\n`);
    return EXIT_OK;
  }

  const getSafeFetcher = (): FetchLike =>
    deps.fetcher ??
    createNodeSafeFetch({
      timeoutMs: parsed.timeoutMs,
    });

  try {
    if (parsed.kind === "check") {
      const fetcher = getSafeFetcher();
      const runAudit = deps.auditUrlFn ?? auditUrl;
      const report: AuditReport = await runAudit(parsed.url, {
        fetcher,
        purpose: parsed.purpose,
        timeoutMs: parsed.timeoutMs,
      });

      if (!report.fetch.ok && report.fetch.status === null) {
        if (parsed.format === "json") {
          io.stdout(`${JSON.stringify(report, null, 2)}\n`);
        } else {
          io.stderr(
            `Error: Failed to fetch ${parsed.url}: ${report.fetch.error ?? "network error"}\n`,
          );
        }
        return EXIT_ERROR;
      }

      const [cwv, renderGap] = await Promise.all([
        parsed.cwv
          ? (deps.fetchCwvFn ?? fetchPageSpeedCwv)(report.finalUrl, parsed.strategy, {
              fetcher: deps.psiFetcher,
              resolveHost: deps.resolveHost ?? resolvePublicHost,
              timeoutMs: parsed.timeoutMs,
            })
          : Promise.resolve<PageSpeedCwvReport | undefined>(undefined),
        parsed.renderGap
          ? (deps.renderGapFn ?? analyzeRenderGapNode)(report.finalUrl, {
              fetcher,
              timeoutMs: parsed.timeoutMs,
            })
          : Promise.resolve<RenderGapReport | undefined>(undefined),
      ]);

      const thresholds = evaluateThresholds(
        report.geo.score,
        report.seo.score,
        parsed.minGeo,
        parsed.minSeo,
      );

      if (parsed.format === "json") {
        const jsonPayload: AuditReport & {
          cwv?: PageSpeedCwvReport;
          renderGap?: RenderGapReport;
          thresholds?: ThresholdEvaluation;
        } = {
          ...report,
          ...(cwv ? { cwv } : {}),
          ...(renderGap ? { renderGap } : {}),
          ...(thresholds ? { thresholds } : {}),
        };
        io.stdout(`${JSON.stringify(jsonPayload, null, 2)}\n`);
      } else if (parsed.format === "markdown") {
        io.stdout(
          formatCheckMarkdown(report, { cwv, renderGap, thresholds }),
        );
      } else {
        io.stdout(
          formatCheckTerminal(report, { color, cwv, renderGap, thresholds }),
        );
      }

      return thresholds && !thresholds.passed ? EXIT_THRESHOLD_FAILED : EXIT_OK;
    }

    if (parsed.kind === "compare") {
      const fetcher = getSafeFetcher();
      const runCompare = deps.compareUrlsFn ?? compareUrls;
      const report: ComparisonReport = await runCompare(
        parsed.yourUrl,
        parsed.competitorUrl,
        {
          fetcher,
          purpose: parsed.purpose,
          timeoutMs: parsed.timeoutMs,
        },
      );

      if (
        (!report.your.report.fetch.ok && report.your.report.fetch.status === null) ||
        (!report.competitor.report.fetch.ok &&
          report.competitor.report.fetch.status === null)
      ) {
        const failedSide = !report.your.report.fetch.ok
          ? `${parsed.yourUrl}: ${report.your.report.fetch.error ?? "network error"}`
          : `${parsed.competitorUrl}: ${report.competitor.report.fetch.error ?? "network error"}`;
        if (parsed.format === "json") {
          io.stdout(`${JSON.stringify(report, null, 2)}\n`);
        } else {
          io.stderr(`Error: Failed to fetch ${failedSide}\n`);
        }
        return EXIT_ERROR;
      }

      if (parsed.format === "json") {
        io.stdout(`${JSON.stringify(report, null, 2)}\n`);
      } else if (parsed.format === "markdown") {
        io.stdout(formatCompareMarkdown(report));
      } else {
        io.stdout(formatCompareTerminal(report, color));
      }
      return EXIT_OK;
    }

    if (parsed.kind === "site") {
      const fetcher = getSafeFetcher();
      const runSite = deps.auditSiteFn ?? auditSite;
      const report: SiteAuditReport = await runSite(parsed.url, {
        fetcher,
        maxPages: parsed.maxPages,
        purpose: parsed.purpose,
        timeoutMs: parsed.timeoutMs,
      });

      const thresholds = evaluateThresholds(
        report.avgGeo,
        report.avgSeo,
        parsed.minGeo,
        parsed.minSeo,
      );

      if (parsed.format === "json") {
        const jsonPayload: SiteAuditReport & {
          thresholds?: ThresholdEvaluation;
        } = {
          ...report,
          ...(thresholds ? { thresholds } : {}),
        };
        io.stdout(`${JSON.stringify(jsonPayload, null, 2)}\n`);
      } else if (parsed.format === "markdown") {
        io.stdout(formatSiteMarkdown(report, { thresholds }));
      } else {
        io.stdout(formatSiteTerminal(report, { color, thresholds }));
      }

      return thresholds && !thresholds.passed ? EXIT_THRESHOLD_FAILED : EXIT_OK;
    }

    // fix-kit
    const fetcher = getSafeFetcher();
    const runAudit = deps.auditUrlFn ?? auditUrl;
    const report: AuditReport = await runAudit(parsed.url, {
      fetcher,
      purpose: parsed.purpose,
      timeoutMs: parsed.timeoutMs,
    });

    if (!report.fetch.ok && report.fetch.status === null) {
      io.stderr(
        `Error: Failed to fetch ${parsed.url}: ${report.fetch.error ?? "network error"}\n`,
      );
      return EXIT_ERROR;
    }

    const bundle = buildFixKitFiles(report.fixKit, parsed.robotsPreset);
    let writtenFiles: GeneratedFixFile[] | undefined;

    if (parsed.outDir) {
      const resolvedOut = path.resolve(parsed.outDir);
      await mkdir(resolvedOut, { recursive: true });
      writtenFiles = [];
      for (const item of bundle) {
        const fullPath = path.join(resolvedOut, item.filename);
        await writeFile(fullPath, item.content, "utf8");
        writtenFiles.push({
          filename: item.filename,
          path: fullPath,
          bytes: Buffer.byteLength(item.content, "utf8"),
          summary: item.summary,
        });
      }
    }

    if (parsed.format === "json") {
      const payload = {
        url: report.url,
        finalUrl: report.finalUrl,
        host: report.host,
        robotsPreset: parsed.robotsPreset,
        ...(parsed.outDir ? { outDir: path.resolve(parsed.outDir) } : {}),
        ...(writtenFiles ? { files: writtenFiles } : {}),
        fixKit: report.fixKit,
      };
      io.stdout(`${JSON.stringify(payload, null, 2)}\n`);
    } else if (parsed.format === "markdown") {
      io.stdout(
        formatFixKitMarkdown(report, {
          robotsPreset: parsed.robotsPreset,
          outDir: parsed.outDir,
          writtenFiles,
        }),
      );
    } else {
      io.stdout(
        formatFixKitTerminal(report, {
          color,
          robotsPreset: parsed.robotsPreset,
          outDir: parsed.outDir,
          writtenFiles,
        }),
      );
    }

    return EXIT_OK;
  } catch (err) {
    io.stderr(`Error: ${formatErrorMessage(err)}\n`);
    return EXIT_ERROR;
  }
}
