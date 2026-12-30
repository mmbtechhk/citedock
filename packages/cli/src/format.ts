import {
  GEO_DIMENSION_IDS,
  GEO_DIMENSION_LABELS,
  PURPOSE_LABELS,
  type AuditGrade,
  type AuditReport,
  type ComparisonReport,
  type ComparisonSide,
  type CwvMetricRating,
  type FixKit,
  type PageSpeedCwvReport,
  type RenderGapReport,
  type RobotsPolicyPreset,
  type SiteAuditReport,
} from "@citedock/core";

export interface ThresholdEvaluation {
  passed: boolean;
  minGeo?: number;
  minSeo?: number;
  actualGeo: number;
  actualSeo: number;
  failures: string[];
}

export interface GeneratedFixFile {
  filename: string;
  path: string;
  bytes: number;
  summary: string;
}

export interface FixKitBundleItem {
  filename: string;
  title: string;
  language: "text" | "json" | "html";
  summary: string;
  content: string;
}

export interface CheckRenderOptions {
  color: boolean;
  cwv?: PageSpeedCwvReport;
  renderGap?: RenderGapReport;
  thresholds?: ThresholdEvaluation;
}

export interface SiteRenderOptions {
  color: boolean;
  thresholds?: ThresholdEvaluation;
}

export interface FixKitRenderOptions {
  color: boolean;
  robotsPreset: RobotsPolicyPreset;
  outDir?: string;
  writtenFiles?: GeneratedFixFile[];
}

export function shouldUseColor(
  env: Record<string, string | undefined> = process.env,
  isTTY = Boolean(process.stdout.isTTY),
): boolean {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
  if (env.TERM === "dumb") return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== "" && env.FORCE_COLOR !== "0") {
    return true;
  }
  return isTTY;
}

interface Palette {
  bold: (s: string) => string;
  dim: (s: string) => string;
  accent: (s: string) => string;
  good: (s: string) => string;
  warn: (s: string) => string;
  bad: (s: string) => string;
  rule: (len?: number) => string;
}

function makePalette(color: boolean): Palette {
  const wrap = (code: string) => (text: string) =>
    color ? `\x1b[${code}m${text}\x1b[0m` : text;
  const dim = wrap("2");
  return {
    bold: wrap("1"),
    dim,
    accent: wrap("34"),
    good: wrap("32"),
    warn: wrap("33"),
    bad: wrap("31"),
    rule: (len = 72) => dim("─".repeat(len)),
  };
}

function gradeBadge(grade: AuditGrade, p: Palette): string {
  const label = `[${grade}]`;
  if (grade === "A") return p.good(label);
  if (grade === "B") return p.accent(label);
  if (grade === "C") return p.warn(label);
  return p.bad(label);
}

function scoreColor(score: number, p: Palette, text: string): string {
  if (score >= 85) return p.good(text);
  if (score >= 65) return p.warn(text);
  return p.bad(text);
}

function bar(score: number, width = 16): string {
  const clamped = Math.max(0, Math.min(100, score));
  const filled = Math.round((clamped / 100) * width);
  return `${"█".repeat(filled)}${"░".repeat(width - filled)}`;
}

function padRight(text: string, width: number): string {
  return text.length >= width ? text : `${text}${" ".repeat(width - text.length)}`;
}

function padLeft(text: string, width: number): string {
  return text.length >= width ? text : `${" ".repeat(width - text.length)}${text}`;
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta.toFixed(1)}`;
  if (delta < 0) return delta.toFixed(1);
  return "0.0";
}

function sideLabel(side: ComparisonSide): string {
  if (side === "you") return "You";
  if (side === "competitor") return "Competitor";
  return "Tie";
}

function formatMs(value: number | null): string {
  if (value === null) return "n/a";
  return value >= 1000 ? `${(value / 1000).toFixed(2)}s` : `${value}ms`;
}

function formatRating(rating: CwvMetricRating, p: Palette): string {
  if (rating === "good") return p.good("GOOD");
  if (rating === "needs_improvement") return p.warn("NEEDS WORK");
  if (rating === "poor") return p.bad("POOR");
  return p.dim("N/A");
}

function mdCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

export function buildFixKitFiles(
  fixKit: FixKit,
  robotsPreset: RobotsPolicyPreset,
): FixKitBundleItem[] {
  const robotsArtifact = fixKit.artifacts.robotsTxt.presets[robotsPreset];
  const rawJson = (fixKit.artifacts.jsonLd.rawJson ?? fixKit.artifacts.jsonLd.code).trimEnd();
  return [
    {
      filename: "llms.txt",
      title: fixKit.artifacts.llmsTxt.title,
      language: "text",
      summary: fixKit.artifacts.llmsTxt.summary,
      content: fixKit.artifacts.llmsTxt.code.endsWith("\n")
        ? fixKit.artifacts.llmsTxt.code
        : `${fixKit.artifacts.llmsTxt.code}\n`,
    },
    {
      filename: "robots.txt",
      title: `${robotsArtifact.title} (${robotsArtifact.presetLabel})`,
      language: "text",
      summary: robotsArtifact.summary,
      content: robotsArtifact.code.endsWith("\n")
        ? robotsArtifact.code
        : `${robotsArtifact.code}\n`,
    },
    {
      filename: "schema.jsonld",
      title: fixKit.artifacts.jsonLd.title,
      language: "json",
      summary: fixKit.artifacts.jsonLd.summary,
      content: `${rawJson}\n`,
    },
    {
      filename: "meta-head.html",
      title: fixKit.artifacts.metaHead.title,
      language: "html",
      summary: fixKit.artifacts.metaHead.summary,
      content: fixKit.artifacts.metaHead.code.endsWith("\n")
        ? fixKit.artifacts.metaHead.code
        : `${fixKit.artifacts.metaHead.code}\n`,
    },
  ];
}

export function formatCheckTerminal(
  report: AuditReport,
  opts: CheckRenderOptions,
): string {
  const p = makePalette(opts.color);
  const lines: string[] = [];
  const { geo, seo, intelligence } = report;
  const { aiEcosystem: ai, seo2027, readinessSummary: rs } = intelligence;

  lines.push(`${p.bold("CITEDOCK")} ${p.dim("· 2027 SEO + GEO Audit")}`);
  lines.push(p.rule());
  lines.push(`Target   ${p.bold(report.finalUrl)}`);
  lines.push(
    `Purpose  ${PURPOSE_LABELS[geo.purpose.type]}  ${p.dim(`(HTTP ${report.fetch.status ?? "err"} · deterministic · 0 tokens)`)}`,
  );
  lines.push("");

  // Headline scorecard
  const overallText = `${report.overallScore.toFixed(1)}/100`;
  const geoText = `${geo.score.toFixed(1)}/100`;
  const seoText = `${seo.score.toFixed(1)}/100`;
  const readyText = `${rs.score}/100`;
  lines.push(
    `${p.bold("SCORES")}   Overall ${scoreColor(report.overallScore, p, overallText)} ${gradeBadge(report.overallGrade, p)}   ` +
      `GEO ${scoreColor(geo.score, p, geoText)} ${gradeBadge(geo.grade, p)}   ` +
      `SEO ${scoreColor(seo.score, p, seoText)} ${gradeBadge(seo.grade, p)}`,
  );
  lines.push(
    `         2027 AI Readiness ${scoreColor(rs.score, p, readyText)} ${p.dim(`— ${rs.label}`)}`,
  );
  lines.push("");

  // 5 GEO Dimensions
  lines.push(p.bold("GEO 5-DIMENSION BREAKDOWN"));
  for (const dimId of GEO_DIMENSION_IDS) {
    const dim = geo.dimensions[dimId];
    const label = padRight(GEO_DIMENSION_LABELS[dimId], 28);
    const val = padLeft(dim.score.toFixed(1), 5);
    lines.push(
      `  ${label} ${scoreColor(dim.score, p, bar(dim.score))}  ${scoreColor(dim.score, p, val)}/100`,
    );
  }
  lines.push("");

  // 14-Bot AI Crawler Matrix + llms.txt + Entity/Hreflang
  lines.push(p.bold("2027 AI ECOSYSTEM & TECHNICAL SIGNALS"));
  lines.push(
    `  AI Search Bots (5)    ${ai.summary.searchAllowed}/${ai.summary.searchTotal} allowed   ` +
      `Live Agents (4)  ${ai.summary.agentAllowed}/${ai.summary.agentTotal} allowed   ` +
      `Training (5)  ${ai.summary.trainingBlocked} blocked / ${ai.summary.trainingAllowed} allowed`,
  );
  lines.push(`  AI Policy Profile     ${ai.summary.policyProfile}`);
  lines.push(
    `  /llms.txt Manifest    ${ai.llmsTxt.status === "valid" ? `Grade ${ai.llmsTxt.grade} (${ai.llmsTxt.score}/100)` : ai.llmsTxt.status}` +
      `${ai.llmsTxt.llmsFullTxtPresent ? " + /llms-full.txt" : ""}`,
  );
  lines.push(
    `  Entity & E-E-A-T      ${seo2027.entityGraph.eeatScore}/100` +
      `  (JSON-LD: ${seo2027.entityGraph.schemaTypes.length > 0 ? seo2027.entityGraph.schemaTypes.slice(0, 4).join(", ") : "none"}` +
      `${seo2027.entityGraph.hasIdCrossLinking ? " · @id linked" : ""})`,
  );
  lines.push(
    `  hreflang & CWV HTML   hreflang: ${seo2027.hreflang.status} (${seo2027.hreflang.entries.length} tags)  ·  ` +
      `CWV HTML readiness: ${seo2027.cwvReadiness.readinessScore}/100`,
  );
  lines.push(
    `  Render Risk (Static)  ${report.renderRisk.riskLevel}  ${p.dim(`— ${report.renderRisk.raw.wordUnits} raw word units`)}`,
  );

  // Blocked search/agent bots callout
  const blockedCritical = ai.crawlers.filter(
    (c) => (c.category === "search" || c.category === "agent") && !c.currentPathAllowed,
  );
  if (blockedCritical.length > 0) {
    lines.push(
      `  ${p.bad("Blocked AI Bots")}       ${blockedCritical.map((c) => c.agent).join(", ")}`,
    );
  }
  lines.push("");

  // SEO Checks Summary
  const seoFails = seo.checks.filter((c) => c.status === "fail");
  const seoWarns = seo.checks.filter((c) => c.status === "warning");
  const seoPasses = seo.checks.filter((c) => c.status === "pass");
  lines.push(
    `${p.bold("TECHNICAL SEO (18 CHECKS)")}  ${p.good(`${seoPasses.length} pass`)}  ·  ${p.warn(`${seoWarns.length} warn`)}  ·  ${p.bad(`${seoFails.length} fail`)}`,
  );
  for (const check of [...seoFails, ...seoWarns].slice(0, 5)) {
    const tag = check.status === "fail" ? p.bad("FAIL") : p.warn("WARN");
    lines.push(`  ${tag}  ${check.title}`);
  }
  lines.push("");

  // Top Prioritized Fixes
  if (geo.fixes.length > 0) {
    lines.push(p.bold("TOP PRIORITIZED FIXES"));
    for (const fix of geo.fixes.slice(0, 5)) {
      const prio =
        fix.priority === "P1"
          ? p.bad(fix.priority)
          : fix.priority === "P2"
            ? p.warn(fix.priority)
            : p.dim(fix.priority);
      lines.push(
        `  ${prio}  ${p.bold(fix.title)} ${p.dim(`(+${fix.expectedLift.toFixed(1)} pts · ${fix.effort} effort)`)}`,
      );
      lines.push(`      ${p.dim(fix.action)}`);
    }
    lines.push("");
  }

  // Optional CWV section
  if (opts.cwv) {
    lines.push(p.bold(`CORE WEB VITALS (${opts.cwv.strategy.toUpperCase()})`));
    if (opts.cwv.source === "unavailable") {
      lines.push(`  ${p.warn("Unavailable")}  ${opts.cwv.unavailableReason ?? "PageSpeed Insights unavailable"}`);
    } else {
      lines.push(
        `  Lighthouse  Perf ${opts.cwv.scores.performance ?? "n/a"} · A11y ${opts.cwv.scores.accessibility ?? "n/a"} · BP ${opts.cwv.scores.bestPractices ?? "n/a"} · SEO ${opts.cwv.scores.seo ?? "n/a"}`,
      );
      lines.push(
        `  Lab CWV     LCP ${formatMs(opts.cwv.labMetrics.lcpMs.value)} (${formatRating(opts.cwv.labMetrics.lcpMs.rating, p)}) · ` +
          `CLS ${opts.cwv.labMetrics.cls.value ?? "n/a"} (${formatRating(opts.cwv.labMetrics.cls.rating, p)}) · ` +
          `TBT ${formatMs(opts.cwv.labMetrics.tbtMs.value)} · TTFB ${formatMs(opts.cwv.labMetrics.ttfbMs.value)}`,
      );
      if (opts.cwv.fieldCrux.available) {
        lines.push(
          `  Field CrUX  ${opts.cwv.fieldCrux.overallCategory ?? "N/A"} (${opts.cwv.fieldCrux.scope}) · ` +
            `LCP ${formatMs(opts.cwv.fieldCrux.lcpMs)} · INP ${formatMs(opts.cwv.fieldCrux.inpMs)} · CLS ${opts.cwv.fieldCrux.cls ?? "n/a"}`,
        );
      } else {
        lines.push(`  Field CrUX  ${p.dim("No field data available for this URL/origin")}`);
      }
    }
    lines.push("");
  }

  // Optional Render-Gap section
  if (opts.renderGap) {
    const rg = opts.renderGap;
    lines.push(p.bold(`JS RENDER-GAP (${rg.mode === "live_browser" ? "LIVE HEADLESS CHROME" : "STATIC FALLBACK"})`));
    const riskColored =
      rg.riskLevel === "ssr_safe"
        ? p.good(rg.riskLevel)
        : rg.riskLevel === "partial_gap"
          ? p.warn(rg.riskLevel)
          : p.bad(rg.riskLevel);
    lines.push(`  Risk Level  ${riskColored}${rg.jsDependencyPercent !== null ? ` (${rg.jsDependencyPercent}% JS-dependent)` : ""}`);
    lines.push(`  Verdict     ${rg.verdict}`);
    if (rg.rendered) {
      lines.push(
        `  DOM Diff    Words ${rg.raw.wordUnits} raw -> ${rg.rendered.wordUnits} rendered · ` +
          `Headings ${rg.raw.headingCount} -> ${rg.rendered.headingCount} · ` +
          `Links ${rg.raw.linkCount} -> ${rg.rendered.linkCount}`,
      );
    } else if (rg.fallbackReason) {
      lines.push(`  Note        ${p.dim(rg.fallbackReason)}`);
    }
    lines.push("");
  }

  // Optional CI Threshold gate
  if (opts.thresholds) {
    lines.push(p.rule());
    if (opts.thresholds.passed) {
      lines.push(
        `${p.good("CI GATE PASSED")}  GEO ${opts.thresholds.actualGeo.toFixed(1)}` +
          `${opts.thresholds.minGeo !== undefined ? ` >= ${opts.thresholds.minGeo}` : ""}` +
          `  ·  SEO ${opts.thresholds.actualSeo.toFixed(1)}` +
          `${opts.thresholds.minSeo !== undefined ? ` >= ${opts.thresholds.minSeo}` : ""}`,
      );
    } else {
      lines.push(`${p.bad("CI GATE FAILED")}`);
      for (const reason of opts.thresholds.failures) {
        lines.push(`  - ${reason}`);
      }
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatCheckMarkdown(
  report: AuditReport,
  opts: Omit<CheckRenderOptions, "color">,
): string {
  const { geo, seo, intelligence } = report;
  const { aiEcosystem: ai, seo2027, readinessSummary: rs } = intelligence;
  const lines: string[] = [];

  lines.push(`## CiteDock Audit — \`${report.host}\``);
  lines.push("");
  lines.push(
    `- **URL:** ${report.finalUrl}`,
  );
  lines.push(
    `- **Overall:** **${report.overallScore.toFixed(1)}/100 (${report.overallGrade})** · **GEO:** ${geo.score.toFixed(1)} (${geo.grade}) · **SEO:** ${seo.score.toFixed(1)} (${seo.grade}) · **2027 Readiness:** ${rs.score}/100 (${rs.label})`,
  );
  if (opts.thresholds) {
    lines.push(
      `- **CI Gate:** ${opts.thresholds.passed ? "PASS" : `FAIL (${opts.thresholds.failures.join("; ")})`}`,
    );
  }
  lines.push("");

  lines.push("### GEO 5-Dimension Breakdown");
  lines.push("");
  lines.push("| Dimension | Score | Summary |");
  lines.push("| --- | ---: | --- |");
  for (const dimId of GEO_DIMENSION_IDS) {
    const dim = geo.dimensions[dimId];
    lines.push(
      `| ${mdCell(GEO_DIMENSION_LABELS[dimId])} | ${dim.score.toFixed(1)}/100 | ${mdCell(dim.summary)} |`,
    );
  }
  lines.push("");

  lines.push("### 2027 AI Ecosystem & Technical Signals");
  lines.push("");
  lines.push("| Signal | Status |");
  lines.push("| --- | --- |");
  lines.push(
    `| AI Search Crawlers (5) | ${ai.summary.searchAllowed}/${ai.summary.searchTotal} allowed |`,
  );
  lines.push(
    `| Live AI User Agents (4) | ${ai.summary.agentAllowed}/${ai.summary.agentTotal} allowed |`,
  );
  lines.push(
    `| Model Training Bots (5) | ${ai.summary.trainingBlocked} blocked / ${ai.summary.trainingAllowed} allowed (${ai.summary.policyProfile}) |`,
  );
  lines.push(
    `| \`/llms.txt\` Manifest | ${ai.llmsTxt.status === "valid" ? `Grade ${ai.llmsTxt.grade} (${ai.llmsTxt.score}/100)` : ai.llmsTxt.status}${ai.llmsTxt.llmsFullTxtPresent ? " + /llms-full.txt" : ""} |`,
  );
  lines.push(
    `| Entity E-E-A-T & JSON-LD | ${seo2027.entityGraph.eeatScore}/100 (${seo2027.entityGraph.schemaTypes.join(", ") || "none"}) |`,
  );
  lines.push(
    `| hreflang Coverage | ${seo2027.hreflang.status} (${seo2027.hreflang.entries.length} tags) |`,
  );
  lines.push(
    `| CWV HTML Readiness | ${seo2027.cwvReadiness.readinessScore}/100 |`,
  );
  lines.push("");

  if (geo.fixes.length > 0) {
    lines.push("### Top Prioritized Fixes");
    lines.push("");
    for (const fix of geo.fixes.slice(0, 5)) {
      lines.push(
        `- **${fix.priority}** (${fix.effort} effort, +${fix.expectedLift.toFixed(1)} pts): **${fix.title}** — ${fix.action}`,
      );
    }
    lines.push("");
  }

  if (opts.cwv) {
    lines.push(`### Core Web Vitals (${opts.cwv.strategy})`);
    lines.push("");
    if (opts.cwv.source === "unavailable") {
      lines.push(`> Unavailable: ${opts.cwv.unavailableReason ?? "PageSpeed Insights unavailable"}`);
    } else {
      lines.push(
        `- **Lighthouse Scores:** Performance ${opts.cwv.scores.performance ?? "n/a"} · Accessibility ${opts.cwv.scores.accessibility ?? "n/a"} · Best Practices ${opts.cwv.scores.bestPractices ?? "n/a"} · SEO ${opts.cwv.scores.seo ?? "n/a"}`,
      );
      lines.push(
        `- **Lab Metrics:** LCP ${formatMs(opts.cwv.labMetrics.lcpMs.value)} (${opts.cwv.labMetrics.lcpMs.rating}) · CLS ${opts.cwv.labMetrics.cls.value ?? "n/a"} (${opts.cwv.labMetrics.cls.rating}) · TBT ${formatMs(opts.cwv.labMetrics.tbtMs.value)} · TTFB ${formatMs(opts.cwv.labMetrics.ttfbMs.value)}`,
      );
      if (opts.cwv.fieldCrux.available) {
        lines.push(
          `- **CrUX Field (${opts.cwv.fieldCrux.scope}):** ${opts.cwv.fieldCrux.overallCategory ?? "N/A"} · LCP ${formatMs(opts.cwv.fieldCrux.lcpMs)} · INP ${formatMs(opts.cwv.fieldCrux.inpMs)} · CLS ${opts.cwv.fieldCrux.cls ?? "n/a"}`,
        );
      }
    }
    lines.push("");
  }

  if (opts.renderGap) {
    lines.push("### JS Render-Gap Analysis");
    lines.push("");
    lines.push(`- **Mode:** \`${opts.renderGap.mode}\``);
    lines.push(`- **Risk Level:** \`${opts.renderGap.riskLevel}\``);
    lines.push(`- **Verdict:** ${opts.renderGap.verdict}`);
    if (opts.renderGap.rendered) {
      lines.push(
        `- **DOM Diff:** Words ${opts.renderGap.raw.wordUnits} -> ${opts.renderGap.rendered.wordUnits} · Headings ${opts.renderGap.raw.headingCount} -> ${opts.renderGap.rendered.headingCount} · Links ${opts.renderGap.raw.linkCount} -> ${opts.renderGap.rendered.linkCount}`,
      );
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatCompareTerminal(
  report: ComparisonReport,
  color: boolean,
): string {
  const p = makePalette(color);
  const lines: string[] = [];

  lines.push(`${p.bold("CITEDOCK COMPARE")} ${p.dim("· Head-to-Head SEO + GEO Battlecard")}`);
  lines.push(p.rule());
  lines.push(`You         ${p.bold(report.your.finalUrl)}`);
  lines.push(`Competitor  ${p.bold(report.competitor.finalUrl)}`);
  lines.push(
    `Winner      ${p.bold(sideLabel(report.winner.overall))}  ` +
      `${p.dim(`(GEO ${formatDelta(report.winner.geoDelta)} · SEO ${formatDelta(report.winner.seoDelta)} · 2027 Readiness ${formatDelta(report.winner.readinessDelta)})`)}`,
  );
  lines.push("");

  lines.push(p.bold("SCOREBOARD"));
  lines.push(
    `  ${padRight("Metric", 20)} ${padLeft("You", 12)}   ${padLeft("Competitor", 12)}   ${padLeft("Delta", 8)}`,
  );
  const rows: [string, string, string, number][] = [
    [
      "Overall",
      `${report.your.overallScore.toFixed(1)} [${report.your.overallGrade}]`,
      `${report.competitor.overallScore.toFixed(1)} [${report.competitor.overallGrade}]`,
      report.your.overallScore - report.competitor.overallScore,
    ],
    [
      "GEO Score",
      `${report.your.geoScore.toFixed(1)} [${report.your.geoGrade}]`,
      `${report.competitor.geoScore.toFixed(1)} [${report.competitor.geoGrade}]`,
      report.winner.geoDelta,
    ],
    [
      "SEO Score",
      `${report.your.seoScore.toFixed(1)} [${report.your.seoGrade}]`,
      `${report.competitor.seoScore.toFixed(1)} [${report.competitor.seoGrade}]`,
      report.winner.seoDelta,
    ],
    [
      "2027 Readiness",
      `${report.your.readinessScore}/100`,
      `${report.competitor.readinessScore}/100`,
      report.winner.readinessDelta,
    ],
  ];
  for (const [label, yVal, cVal, delta] of rows) {
    const dStr = padLeft(formatDelta(delta), 8);
    const dColored = delta > 0.5 ? p.good(dStr) : delta < -0.5 ? p.bad(dStr) : p.dim(dStr);
    lines.push(
      `  ${padRight(label, 20)} ${padLeft(yVal, 12)}   ${padLeft(cVal, 12)}   ${dColored}`,
    );
  }
  lines.push("");

  lines.push(p.bold("5-DIMENSION GEO DELTAS"));
  for (const d of report.dimensionDeltas) {
    const dStr = padLeft(formatDelta(d.delta), 7);
    const dColored = d.delta > 0.5 ? p.good(dStr) : d.delta < -0.5 ? p.bad(dStr) : p.dim(dStr);
    lines.push(
      `  ${padRight(d.label, 28)} ${padLeft(d.yourScore.toFixed(1), 5)} vs ${padLeft(d.competitorScore.toFixed(1), 5)}  (${dColored})`,
    );
  }
  lines.push("");

  lines.push(p.bold("AI CRAWLER & 2027 CAPABILITY MATRIX"));
  for (const row of report.matrix) {
    const adv =
      row.advantage === "you"
        ? p.good("YOU")
        : row.advantage === "competitor"
          ? p.bad("COMP")
          : p.dim("TIE");
    lines.push(`  ${padRight(row.label, 34)} ${adv}`);
    lines.push(`    You: ${row.yourValue}  |  Competitor: ${row.competitorValue}`);
  }
  lines.push("");

  if (report.quickestOvertake.length > 0) {
    lines.push(p.bold("TOP 3 QUICKEST OVERTAKE ACTIONS"));
    for (const action of report.quickestOvertake) {
      const prio =
        action.priority === "P1"
          ? p.bad(action.priority)
          : action.priority === "P2"
            ? p.warn(action.priority)
            : p.dim(action.priority);
      lines.push(
        `  #${action.rank} [${prio}] ${p.bold(action.title)} ${p.dim(`(+${action.estimatedGain} est. pts · ${action.effort} effort)`)}`,
      );
      lines.push(`     ${p.dim(action.why)}`);
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatCompareMarkdown(report: ComparisonReport): string {
  const lines: string[] = [];
  lines.push(`## CiteDock Comparison — \`${report.your.host}\` vs \`${report.competitor.host}\``);
  lines.push("");
  lines.push(`- **Winner:** **${sideLabel(report.winner.overall)}** (GEO ${formatDelta(report.winner.geoDelta)} · SEO ${formatDelta(report.winner.seoDelta)} · 2027 Readiness ${formatDelta(report.winner.readinessDelta)})`);
  lines.push("");

  lines.push("### Scoreboard");
  lines.push("");
  lines.push("| Metric | You | Competitor | Delta |");
  lines.push("| --- | ---: | ---: | ---: |");
  lines.push(
    `| Overall | ${report.your.overallScore.toFixed(1)} (${report.your.overallGrade}) | ${report.competitor.overallScore.toFixed(1)} (${report.competitor.overallGrade}) | ${formatDelta(report.your.overallScore - report.competitor.overallScore)} |`,
  );
  lines.push(
    `| GEO | ${report.your.geoScore.toFixed(1)} (${report.your.geoGrade}) | ${report.competitor.geoScore.toFixed(1)} (${report.competitor.geoGrade}) | ${formatDelta(report.winner.geoDelta)} |`,
  );
  lines.push(
    `| SEO | ${report.your.seoScore.toFixed(1)} (${report.your.seoGrade}) | ${report.competitor.seoScore.toFixed(1)} (${report.competitor.seoGrade}) | ${formatDelta(report.winner.seoDelta)} |`,
  );
  lines.push(
    `| 2027 Readiness | ${report.your.readinessScore}/100 | ${report.competitor.readinessScore}/100 | ${formatDelta(report.winner.readinessDelta)} |`,
  );
  lines.push("");

  lines.push("### 5-Dimension GEO Deltas");
  lines.push("");
  lines.push("| Dimension | You | Competitor | Delta | Leader |");
  lines.push("| --- | ---: | ---: | ---: | --- |");
  for (const d of report.dimensionDeltas) {
    lines.push(
      `| ${mdCell(d.label)} | ${d.yourScore.toFixed(1)} | ${d.competitorScore.toFixed(1)} | ${formatDelta(d.delta)} | ${sideLabel(d.winner)} |`,
    );
  }
  lines.push("");

  lines.push("### AI Crawler & Capability Matrix");
  lines.push("");
  lines.push("| Signal | You | Competitor | Advantage |");
  lines.push("| --- | --- | --- | --- |");
  for (const row of report.matrix) {
    lines.push(
      `| ${mdCell(row.label)} | ${mdCell(row.yourValue)} | ${mdCell(row.competitorValue)} | ${sideLabel(row.advantage)} |`,
    );
  }
  lines.push("");

  lines.push("### Top 3 Quickest Overtake Actions");
  lines.push("");
  for (const action of report.quickestOvertake) {
    lines.push(
      `${action.rank}. **${action.priority}** (${action.effort} effort, +${action.estimatedGain} pts): **${action.title}** — ${action.why}`,
    );
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatSiteTerminal(
  report: SiteAuditReport,
  opts: SiteRenderOptions,
): string {
  const p = makePalette(opts.color);
  const lines: string[] = [];

  lines.push(`${p.bold("CITEDOCK SITE AUDIT")} ${p.dim("· Multi-Page SEO + GEO Crawl")}`);
  lines.push(p.rule());
  lines.push(`Seed URL    ${p.bold(report.seedUrl)}`);
  lines.push(
    `Coverage    ${report.pagesScanned}/${report.maxPages} scanned (${report.pagesDiscovered} discovered · sitemap: ${report.sitemapFound ? `found, ${report.sitemapUrlCount} URLs` : "not found"})`,
  );
  lines.push(
    `Averages    Overall ${scoreColor(report.overallScore, p, `${report.overallScore.toFixed(1)}/100`)} ${gradeBadge(report.overallGrade, p)}   ` +
      `GEO ${scoreColor(report.avgGeo, p, report.avgGeo.toFixed(1))}   ` +
      `SEO ${scoreColor(report.avgSeo, p, report.avgSeo.toFixed(1))}   ` +
      `Readiness ${scoreColor(report.avgReadiness, p, report.avgReadiness.toFixed(1))}`,
  );
  lines.push("");

  lines.push(p.bold("PER-PAGE SCORECARD"));
  for (const page of report.pages) {
    lines.push(
      `  ${scoreColor(page.overallScore, p, padLeft(page.overallScore.toFixed(1), 5))} [${page.overallGrade}]  ` +
        `GEO ${padLeft(page.geoScore.toFixed(1), 5)}  SEO ${padLeft(page.seoScore.toFixed(1), 5)}  ${page.url}`,
    );
    if (page.topIssue) {
      lines.push(`      ${p.dim(`Top issue: ${page.topIssue}`)}`);
    }
  }
  if (report.failedPages.length > 0) {
    lines.push("");
    lines.push(p.bold("FAILED PAGES"));
    for (const fail of report.failedPages) {
      lines.push(`  ${p.bad("FAIL")}  ${fail.url} — ${fail.error}`);
    }
  }
  lines.push("");

  if (report.issues.length > 0) {
    lines.push(p.bold("CROSS-PAGE CONFLICTS & ISSUES"));
    for (const issue of report.issues) {
      const sev =
        issue.severity === "blocker"
          ? p.bad("BLOCKER")
          : issue.severity === "major"
            ? p.warn("MAJOR")
            : p.dim("MINOR");
      lines.push(`  ${sev}  ${p.bold(issue.title)} ${p.dim(`(${issue.affectedUrls.length} URLs)`)}`);
      lines.push(`         ${p.dim(issue.detail)}`);
    }
    lines.push("");
  }

  if (report.actions.length > 0) {
    lines.push(p.bold("PRIORITIZED SITE ACTIONS"));
    for (const action of report.actions) {
      const prio =
        action.priority === "P1"
          ? p.bad(action.priority)
          : action.priority === "P2"
            ? p.warn(action.priority)
            : p.dim(action.priority);
      lines.push(`  ${prio}  ${p.bold(action.title)} ${p.dim(`(${action.affectedCount} pages)`)}`);
      lines.push(`      ${p.dim(action.why)}`);
    }
    lines.push("");
  }

  if (opts.thresholds) {
    lines.push(p.rule());
    if (opts.thresholds.passed) {
      lines.push(
        `${p.good("CI GATE PASSED")}  Avg GEO ${opts.thresholds.actualGeo.toFixed(1)}` +
          `${opts.thresholds.minGeo !== undefined ? ` >= ${opts.thresholds.minGeo}` : ""}` +
          `  ·  Avg SEO ${opts.thresholds.actualSeo.toFixed(1)}` +
          `${opts.thresholds.minSeo !== undefined ? ` >= ${opts.thresholds.minSeo}` : ""}`,
      );
    } else {
      lines.push(`${p.bad("CI GATE FAILED")}`);
      for (const reason of opts.thresholds.failures) {
        lines.push(`  - ${reason}`);
      }
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatSiteMarkdown(
  report: SiteAuditReport,
  opts: Omit<SiteRenderOptions, "color">,
): string {
  const lines: string[] = [];
  lines.push(`## CiteDock Site Audit — \`${report.host}\``);
  lines.push("");
  lines.push(
    `- **Seed URL:** ${report.seedUrl}`,
  );
  lines.push(
    `- **Pages Scanned:** ${report.pagesScanned}/${report.maxPages} (${report.pagesDiscovered} discovered · sitemap: ${report.sitemapFound ? `${report.sitemapUrlCount} URLs` : "not found"})`,
  );
  lines.push(
    `- **Site Averages:** Overall **${report.overallScore.toFixed(1)}/100 (${report.overallGrade})** · GEO **${report.avgGeo.toFixed(1)}** · SEO **${report.avgSeo.toFixed(1)}** · 2027 Readiness **${report.avgReadiness.toFixed(1)}**`,
  );
  if (opts.thresholds) {
    lines.push(
      `- **CI Gate:** ${opts.thresholds.passed ? "PASS" : `FAIL (${opts.thresholds.failures.join("; ")})`}`,
    );
  }
  lines.push("");

  lines.push("### Page Scorecard");
  lines.push("");
  lines.push("| Page | Overall | GEO | SEO | Readiness | Top Issue |");
  lines.push("| --- | ---: | ---: | ---: | ---: | --- |");
  for (const page of report.pages) {
    lines.push(
      `| ${mdCell(page.url)} | ${page.overallScore.toFixed(1)} (${page.overallGrade}) | ${page.geoScore.toFixed(1)} | ${page.seoScore.toFixed(1)} | ${page.readinessScore} | ${mdCell(page.topIssue ?? "—")} |`,
    );
  }
  lines.push("");

  if (report.issues.length > 0) {
    lines.push("### Cross-Page Conflicts");
    lines.push("");
    for (const issue of report.issues) {
      lines.push(
        `- **${issue.severity.toUpperCase()}** — **${issue.title}** (${issue.affectedUrls.length} page(s)): ${issue.detail}`,
      );
    }
    lines.push("");
  }

  if (report.actions.length > 0) {
    lines.push("### Prioritized Site Actions");
    lines.push("");
    for (const action of report.actions) {
      lines.push(
        `- **${action.priority}**: **${action.title}** (${action.affectedCount} page(s)) — ${action.why}`,
      );
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatFixKitTerminal(
  report: AuditReport,
  opts: FixKitRenderOptions,
): string {
  const p = makePalette(opts.color);
  const lines: string[] = [];

  lines.push(`${p.bold("CITEDOCK FIX KIT")} ${p.dim(`· robots preset: ${opts.robotsPreset}`)}`);
  lines.push(p.rule());
  lines.push(`Target   ${p.bold(report.finalUrl)}`);

  if (opts.writtenFiles && opts.outDir) {
    lines.push(`Output   ${p.good(opts.outDir)}`);
    lines.push("");
    lines.push(p.bold("GENERATED FILES"));
    for (const file of opts.writtenFiles) {
      lines.push(`  ${p.good("WROTE")}  ${padRight(file.filename, 16)} ${p.dim(`${file.bytes} bytes`)}  ${p.dim(file.summary)}`);
    }
    return `${lines.join("\n").trimEnd()}\n`;
  }

  const bundle = buildFixKitFiles(report.fixKit, opts.robotsPreset);
  for (const item of bundle) {
    lines.push("");
    lines.push(`${p.bold(`=== ${item.filename} ===`)} ${p.dim(`(${item.title})`)}`);
    lines.push(item.content.trimEnd());
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatFixKitMarkdown(
  report: AuditReport,
  opts: Omit<FixKitRenderOptions, "color">,
): string {
  const lines: string[] = [];
  lines.push(`## CiteDock Fix Kit — \`${report.host}\``);
  lines.push("");
  lines.push(`- **Target:** ${report.finalUrl}`);
  lines.push(`- **Robots Preset:** \`${opts.robotsPreset}\``);

  if (opts.writtenFiles && opts.outDir) {
    lines.push(`- **Output Directory:** \`${opts.outDir}\``);
    lines.push("");
    lines.push("| File | Bytes | Summary |");
    lines.push("| --- | ---: | --- |");
    for (const file of opts.writtenFiles) {
      lines.push(`| \`${file.filename}\` | ${file.bytes} | ${mdCell(file.summary)} |`);
    }
    return `${lines.join("\n").trimEnd()}\n`;
  }

  const bundle = buildFixKitFiles(report.fixKit, opts.robotsPreset);
  for (const item of bundle) {
    const fence =
      item.language === "json" ? "json" : item.language === "html" ? "html" : "text";
    lines.push("");
    lines.push(`### \`${item.filename}\``);
    lines.push("");
    lines.push(item.summary);
    lines.push("");
    lines.push(`\`\`\`${fence}`);
    lines.push(item.content.trimEnd());
    lines.push("```");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
