export {
  CLI_VERSION,
  CliUsageError,
  parseCliArgs,
  renderHelp,
  type CheckCommand,
  type CliCommandName,
  type CompareCommand,
  type FixKitCommand,
  type HelpCommand,
  type OutputFormat,
  type ParsedCommand,
  type SiteCommand,
  type VersionCommand,
} from "./args.js";

export {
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
  type CheckRenderOptions,
  type FixKitBundleItem,
  type FixKitRenderOptions,
  type GeneratedFixFile,
  type SiteRenderOptions,
  type ThresholdEvaluation,
} from "./format.js";

export {
  EXIT_ERROR,
  EXIT_OK,
  EXIT_THRESHOLD_FAILED,
  evaluateThresholds,
  runCli,
  type CliDependencies,
  type CliIo,
} from "./runner.js";
