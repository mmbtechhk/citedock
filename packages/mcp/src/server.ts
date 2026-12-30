import type { Readable, Writable } from "node:stream";
import {
  executeMcpTool,
  isMcpToolName,
  MCP_TOOLS,
  type McpToolDependencies,
} from "./tools.js";

export const MCP_SERVER_NAME = "@citedock/mcp";
export const MCP_SERVER_VERSION = "0.1.0";
export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"] as const;
export const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcSuccessResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result: unknown;
}

export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcErrorResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  error: JsonRpcErrorObject;
}

export type JsonRpcResponse = JsonRpcSuccessResponse | JsonRpcErrorResponse;

export const JSON_RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
} as const;

function makeError(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcErrorResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

function makeSuccess(id: JsonRpcId, result: unknown): JsonRpcSuccessResponse {
  return {
    jsonrpc: "2.0",
    id,
    result,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function negotiateProtocolVersion(requested: unknown): string {
  if (
    typeof requested === "string" &&
    (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
  ) {
    return requested;
  }
  return LATEST_PROTOCOL_VERSION;
}

export interface McpServer {
  handleMessage: (
    raw: unknown,
  ) => Promise<JsonRpcResponse | JsonRpcResponse[] | null>;
  handleLine: (line: string) => Promise<string | null>;
}

export function createMcpServer(deps: McpToolDependencies = {}): McpServer {
  async function handleSingle(raw: unknown): Promise<JsonRpcResponse | null> {
    if (!isPlainObject(raw)) {
      return makeError(
        null,
        JSON_RPC_ERRORS.INVALID_REQUEST,
        "Invalid Request: JSON-RPC message must be an object.",
      );
    }

    const hasId = Object.prototype.hasOwnProperty.call(raw, "id");
    const rawId = raw.id;
    const id: JsonRpcId =
      typeof rawId === "string" || typeof rawId === "number" || rawId === null
        ? rawId
        : null;

    if (raw.jsonrpc !== "2.0" || typeof raw.method !== "string" || !raw.method) {
      return makeError(
        hasId ? id : null,
        JSON_RPC_ERRORS.INVALID_REQUEST,
        'Invalid Request: expected {"jsonrpc":"2.0","method":"..."}.',
      );
    }

    const method = raw.method;
    const params = raw.params;

    // Notifications carry no `id` and MUST NOT produce a JSON-RPC response.
    if (!hasId) {
      return null;
    }

    if (params !== undefined && !isPlainObject(params)) {
      return makeError(
        id,
        JSON_RPC_ERRORS.INVALID_PARAMS,
        "Invalid params: expected a JSON object.",
      );
    }

    if (method === "initialize") {
      const protocolVersion = negotiateProtocolVersion(params?.protocolVersion);
      return makeSuccess(id, {
        protocolVersion,
        capabilities: {
          tools: {
            listChanged: false,
          },
        },
        serverInfo: {
          name: MCP_SERVER_NAME,
          version: MCP_SERVER_VERSION,
        },
        instructions:
          "CiteDock MCP exposes 6 deterministic ($0 LLM) SEO + GEO audit tools: audit_url, compare_urls, audit_site, generate_fix_kit, check_render_gap, and check_cwv. All URL tools enforce public-internet SSRF validation.",
      });
    }

    if (method === "ping") {
      return makeSuccess(id, {});
    }

    if (method === "tools/list") {
      return makeSuccess(id, {
        tools: MCP_TOOLS,
      });
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      if (typeof toolName !== "string" || !toolName.trim()) {
        return makeError(
          id,
          JSON_RPC_ERRORS.INVALID_PARAMS,
          'Invalid params: "name" must be a non-empty string.',
        );
      }
      if (!isMcpToolName(toolName)) {
        return makeError(
          id,
          JSON_RPC_ERRORS.INVALID_PARAMS,
          `Unknown tool: "${toolName}".`,
        );
      }
      const result = await executeMcpTool(toolName, params?.arguments, deps);
      return makeSuccess(id, result);
    }

    return makeError(
      id,
      JSON_RPC_ERRORS.METHOD_NOT_FOUND,
      `Method not found: "${method}".`,
    );
  }

  async function handleMessage(
    raw: unknown,
  ): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
    if (Array.isArray(raw)) {
      if (raw.length === 0) {
        return makeError(
          null,
          JSON_RPC_ERRORS.INVALID_REQUEST,
          "Invalid Request: batch array cannot be empty.",
        );
      }
      const results = await Promise.all(raw.map((item) => handleSingle(item)));
      const nonNull = results.filter(
        (res): res is JsonRpcResponse => res !== null,
      );
      return nonNull.length > 0 ? nonNull : null;
    }
    return handleSingle(raw);
  }

  async function handleLine(line: string): Promise<string | null> {
    const trimmed = line.trim();
    if (!trimmed) return null;

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return JSON.stringify(
        makeError(
          null,
          JSON_RPC_ERRORS.PARSE_ERROR,
          "Parse error: invalid JSON payload.",
        ),
      );
    }

    try {
      const response = await handleMessage(parsed);
      return response === null ? null : JSON.stringify(response);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return JSON.stringify(
        makeError(null, JSON_RPC_ERRORS.INTERNAL_ERROR, message),
      );
    }
  }

  return {
    handleMessage,
    handleLine,
  };
}

export interface RunStdioOptions {
  stdin?: Readable;
  stdout?: Writable;
  stderr?: Writable;
  deps?: McpToolDependencies;
}

/**
 * Runs the newline-delimited JSON-RPC 2.0 MCP server over stdin/stdout.
 * Resolves cleanly once `stdin` closes and all in-flight requests finish writing.
 */
export function runStdioServer(options: RunStdioOptions = {}): Promise<void> {
  const stdin = options.stdin ?? process.stdin;
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const server = createMcpServer(options.deps);

  return new Promise<void>((resolve) => {
    let buffer = "";
    let ended = false;
    let inFlight = 0;

    const maybeFinish = () => {
      if (ended && inFlight === 0) {
        resolve();
      }
    };

    const dispatchLine = (line: string) => {
      if (!line.trim()) return;
      inFlight += 1;
      void server
        .handleLine(line)
        .then((responseLine) => {
          if (responseLine !== null) {
            stdout.write(`${responseLine}\n`);
          }
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          stderr.write(`[citedock-mcp] internal error: ${msg}\n`);
        })
        .finally(() => {
          inFlight -= 1;
          maybeFinish();
        });
    };

    stdin.setEncoding("utf8");

    stdin.on("data", (chunk: string) => {
      buffer += chunk;
      let newlineIdx = buffer.indexOf("\n");
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).replace(/\r$/, "");
        buffer = buffer.slice(newlineIdx + 1);
        dispatchLine(line);
        newlineIdx = buffer.indexOf("\n");
      }
    });

    stdin.on("end", () => {
      if (buffer.trim()) {
        const remaining = buffer.replace(/\r$/, "");
        buffer = "";
        dispatchLine(remaining);
      }
      ended = true;
      maybeFinish();
    });

    stdin.on("error", (err) => {
      stderr.write(`[citedock-mcp] stdin error: ${err.message}\n`);
      ended = true;
      maybeFinish();
    });
  });
}
