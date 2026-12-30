#!/usr/bin/env node
import {
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  runStdioServer,
} from "./server.js";
import { MCP_TOOLS } from "./tools.js";

const args = process.argv.slice(2);

if (args.includes("--version") || args.includes("-v")) {
  process.stdout.write(`${MCP_SERVER_VERSION}\n`);
  process.exit(0);
}

if (args.includes("--help") || args.includes("-h")) {
  const toolNames = MCP_TOOLS.map((t) => `  - ${t.name}`).join("\n");
  process.stdout.write(
    [
      `${MCP_SERVER_NAME} v${MCP_SERVER_VERSION} — Model Context Protocol (MCP) stdio server`,
      "",
      "Usage:",
      "  citedock-mcp          Start JSON-RPC 2.0 MCP server on stdin/stdout",
      "  citedock-mcp --help   Show this help message",
      "  citedock-mcp --version Print version",
      "",
      `Exposed Tools (${MCP_TOOLS.length}):`,
      toolNames,
      "",
    ].join("\n"),
  );
  process.exit(0);
}

void runStdioServer().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`[citedock-mcp] fatal: ${message}\n`);
  process.exitCode = 1;
});
