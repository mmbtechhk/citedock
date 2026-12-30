// Node.js 22 enhanced adapter (`@citedock/core/node`).
// Provides DNS-pinned SSRF-safe fetch and isolated Headless Chrome CDP render-gap analysis.
// Never imported by `@citedock/core` so Cloudflare Workers bundles remain 100% Node-free.

import { spawn, type ChildProcess } from "node:child_process";
import { lookup } from "node:dns/promises";
import {
  accessSync,
  constants as fsConstants,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import {
  DEFAULT_FETCH_TIMEOUT_MS,
  MAX_BODY_BYTES,
  readBoundedText,
  safeFetch,
} from "./fetch.js";
import {
  computeRenderGapReport,
  type RenderGapReport,
} from "./render-gap.js";
import type { FetchLike, FetchRequestInit } from "./types.js";
import {
  SsrfBlockedError,
  assertPublicUrl,
  isBlockedHost,
  isIPv4,
  isIPv6,
  normalizeUrl,
} from "./url.js";

export const RENDER_TIMEOUT_MS = 15_000;
export const MAX_CONCURRENT_BROWSER_RENDERS = 2;
const RENDER_CACHE_TTL_MS = 15 * 60 * 1000;
const RENDER_CACHE_MAX_ENTRIES = 100;

export interface ResolvedHostAddress {
  address: string;
  family: 4 | 6;
}

export interface NodeSafeFetchOptions {
  timeoutMs?: number;
  resolveHost?: (hostname: string) => Promise<ResolvedHostAddress>;
}

async function boundedDnsLookup(
  hostname: string,
  timeoutMs: number,
): Promise<{ address: string; family: number }[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`DNS lookup timed out after ${timeoutMs}ms`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Resolves a hostname via DNS and verifies EVERY returned A/AAAA record against
 * `isBlockedHost` to defend against DNS rebinding and private-network SSRF.
 */
export async function resolvePublicHost(
  hostname: string,
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<ResolvedHostAddress> {
  const host = hostname
    .trim()
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .replace(/\.+$/, "");

  if (isBlockedHost(host)) {
    throw new SsrfBlockedError(host, `Blocked host: ${host}`);
  }

  if (isIPv4(host)) return { address: host, family: 4 };
  if (isIPv6(host)) return { address: host, family: 6 };

  const records = await boundedDnsLookup(host, timeoutMs);
  if (
    records.length === 0 ||
    records.some((record) => isBlockedHost(record.address))
  ) {
    throw new SsrfBlockedError(
      host,
      `Hostname resolved to a blocked private/internal IP address: ${host}`,
    );
  }

  const first = records[0];
  return {
    address: first.address,
    family: first.family === 6 ? 6 : 4,
  };
}

/**
 * Creates a Node.js `FetchLike` implementation that resolves DNS first, blocks any
 * private/loopback/metadata IP records, and pins the validated IP address directly
 * onto the HTTP(S) socket while preserving TLS SNI & certificate verification.
 */
export function createNodeSafeFetch(
  options: NodeSafeFetchOptions = {},
): FetchLike {
  const defaultTimeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const resolver =
    options.resolveHost ??
    ((host: string) => resolvePublicHost(host, defaultTimeoutMs));

  return async function nodeSafeFetch(
    input: string | URL,
    init?: FetchRequestInit,
  ): Promise<Response> {
    const url = assertPublicUrl(input);
    const pinned = await resolver(url.hostname);

    return new Promise<Response>((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        const abortErr = new Error("Request aborted");
        abortErr.name = "AbortError";
        req.destroy(abortErr);
      };

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        init?.signal?.removeEventListener("abort", onAbort);
        reject(err);
      };

      const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(
        url,
        {
          method: init?.method ?? "GET",
          headers: init?.headers,
          agent: false,
          lookup: (_host, lookupOpts, callback) => {
            if (lookupOpts.all) {
              (
                callback as unknown as (
                  error: null,
                  addresses: { address: string; family: number }[],
                ) => void
              )(null, [pinned]);
            } else {
              callback(null, pinned.address, pinned.family);
            }
          },
        },
        (res) => {
          const responseHeaders = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            if (value !== undefined) {
              responseHeaders.set(
                name,
                Array.isArray(value) ? value.join(", ") : value,
              );
            }
          }
          const status = res.statusCode ?? 502;
          const body =
            status === 204 || status === 205 || status === 304
              ? null
              : (Readable.toWeb(res) as ReadableStream<Uint8Array>);

          const cleanup = () => {
            clearTimeout(timer);
            init?.signal?.removeEventListener("abort", onAbort);
          };
          res.on("end", cleanup);
          res.on("close", cleanup);

          if (!settled) {
            settled = true;
            resolve(new Response(body, { status, headers: responseHeaders }));
          }
        },
      );

      if (init?.signal?.aborted) {
        onAbort();
        return;
      }
      init?.signal?.addEventListener("abort", onAbort, { once: true });

      const timer = setTimeout(() => {
        req.destroy(new Error(`Request timed out after ${defaultTimeoutMs}ms`));
      }, defaultTimeoutMs);

      req.on("error", (err) => finishReject(err));
      req.end();
    });
  };
}

function isExecutable(filePath: string): boolean {
  try {
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Auto-detects an installed Chrome/Chromium executable without spawning a shell.
 * Honors `CITEDOCK_CHROME_PATH` (set to "none"/"off"/"false" to force static fallback).
 */
export function findChromeBinary(explicitPath?: string): string | null {
  const envPath = (
    explicitPath ??
    process.env.CITEDOCK_CHROME_PATH ??
    ""
  ).trim();
  if (envPath) {
    if (/^(?:none|off|disabled|false)$/i.test(envPath)) return null;
    if (isExecutable(envPath)) return envPath;
  }

  const fixedCandidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ];
  for (const candidate of fixedCandidates) {
    if (isExecutable(candidate)) return candidate;
  }

  const pathDirs = (process.env.PATH ?? "")
    .split(path.delimiter)
    .filter(Boolean);
  const binNames = [
    "chromium",
    "chromium-browser",
    "google-chrome",
    "google-chrome-stable",
  ];
  for (const bin of binNames) {
    for (const dir of pathDirs) {
      const full = path.join(dir, bin);
      if (isExecutable(full)) return full;
    }
  }
  return null;
}

/** Validates every outbound subresource / navigation request inside Headless Chrome against SSRF. */
export async function isAllowedBrowserRequest(
  rawUrl: string,
  dnsCache: Map<string, boolean>,
  resolveHost: (hostname: string) => Promise<ResolvedHostAddress> = resolvePublicHost,
): Promise<boolean> {
  const trimmed = rawUrl.trim();
  if (
    trimmed === "about:blank" ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return true;
  }
  const parsed = normalizeUrl(trimmed);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase();
  if (isBlockedHost(host)) return false;
  const cached = dnsCache.get(host);
  if (cached !== undefined) return cached;
  try {
    await resolveHost(host);
    dnsCache.set(host, true);
    return true;
  } catch {
    dnsCache.set(host, false);
    return false;
  }
}

interface CdpMessage {
  id?: number;
  sessionId?: string;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
}

function waitForDevToolsWs(
  proc: ChildProcess,
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffer = "";
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      finish(() => reject(new Error("Headless Chrome startup timed out")));
    }, Math.min(timeoutMs, 6000));

    proc.stderr?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const match = buffer.match(
        /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/,
      );
      if (match) finish(() => resolve(match[1]));
    });
    proc.once("error", (err) => finish(() => reject(err)));
    proc.once("exit", (code) => {
      finish(() =>
        reject(
          new Error(
            `Chrome exited before DevTools ready (code ${code ?? "null"})`,
          ),
        ),
      );
    });
  });
}

/**
 * Renders a validated public URL in an isolated Headless Chrome instance via CDP,
 * intercepting all outbound requests via `Fetch.enable` to enforce SSRF protection,
 * enforcing a hard timeout, and guaranteeing process and temp-profile cleanup.
 */
export async function renderWithIsolatedChrome(
  targetUrl: URL,
  chromePath: string,
  timeoutMs: number = RENDER_TIMEOUT_MS,
): Promise<
  { ok: true; html: string; durationMs: number } | { ok: false; error: string }
> {
  const startedAt = Date.now();
  const tempDir = mkdtempSync(path.join(tmpdir(), "citedock-render-gap-"));
  let proc: ChildProcess | null = null;
  const refs: { ws: WebSocket | null } = { ws: null };
  let hardTimer: ReturnType<typeof setTimeout> | undefined;

  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-translate",
    "--metrics-recording-only",
    "--mute-audio",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--window-size=1440,900",
    `--user-data-dir=${tempDir}`,
    "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1",
    "about:blank",
  ];

  try {
    proc = spawn(chromePath, args, {
      stdio: ["ignore", "ignore", "pipe"],
    });

    const deadline = startedAt + timeoutMs;
    const remaining = () => Math.max(250, deadline - Date.now());
    const wsUrl = await waitForDevToolsWs(proc, remaining());

    const resultHtml = await new Promise<string>((resolve, reject) => {
      let finished = false;
      let nextCmdId = 1;
      let sessionId: string | null = null;
      let domSettled = false;
      const dnsCache = new Map<string, boolean>();
      const pending = new Map<
        number,
        {
          resolve: (res: Record<string, unknown>) => void;
          reject: (err: Error) => void;
        }
      >();

      const fail = (err: Error) => {
        if (finished) return;
        finished = true;
        clearTimeout(hardTimer);
        for (const entry of pending.values()) entry.reject(err);
        pending.clear();
        reject(err);
      };

      const succeed = (html: string) => {
        if (finished) return;
        finished = true;
        clearTimeout(hardTimer);
        resolve(html);
      };

      hardTimer = setTimeout(() => {
        fail(
          new Error(
            `Headless browser render timed out after ${Math.round(timeoutMs / 1000)}s`,
          ),
        );
      }, remaining());

      const socket = new WebSocket(wsUrl);
      refs.ws = socket;

      const send = (
        method: string,
        params: Record<string, unknown> = {},
        targetSessionId?: string,
      ): Promise<Record<string, unknown>> =>
        new Promise((res, rej) => {
          if (socket.readyState !== WebSocket.OPEN) {
            rej(new Error("CDP WebSocket closed"));
            return;
          }
          const id = nextCmdId;
          nextCmdId += 1;
          pending.set(id, { resolve: res, reject: rej });
          const payload: Record<string, unknown> = { id, method, params };
          if (targetSessionId) payload.sessionId = targetSessionId;
          socket.send(JSON.stringify(payload));
        });

      const captureDom = async () => {
        if (domSettled || finished || !sessionId) return;
        domSettled = true;
        try {
          await new Promise((r) =>
            setTimeout(r, Math.min(1100, Math.max(150, remaining() - 500))),
          );
          if (finished || !sessionId) return;

          const hrefEval = await send(
            "Runtime.evaluate",
            { expression: "window.location.href", returnByValue: true },
            sessionId,
          );
          const finalHref = String(
            (hrefEval.result as { value?: unknown } | undefined)?.value ?? "",
          );
          if (
            !finalHref.startsWith("http://") &&
            !finalHref.startsWith("https://")
          ) {
            fail(
              new Error(`Browser navigation failed (${finalHref || "empty URL"})`),
            );
            return;
          }

          const domEval = await send(
            "Runtime.evaluate",
            {
              expression:
                "document.documentElement ? document.documentElement.outerHTML : ''",
              returnByValue: true,
            },
            sessionId,
          );
          const outerHtml = String(
            (domEval.result as { value?: unknown } | undefined)?.value ?? "",
          );
          succeed(outerHtml.slice(0, MAX_BODY_BYTES));
        } catch (err) {
          fail(err instanceof Error ? err : new Error("DOM extraction failed"));
        }
      };

      socket.addEventListener("error", () =>
        fail(new Error("CDP WebSocket connection error")),
      );
      socket.addEventListener("close", () => {
        if (!finished) fail(new Error("CDP WebSocket closed unexpectedly"));
      });

      socket.addEventListener("message", (event) => {
        if (finished) return;
        let msg: CdpMessage;
        try {
          msg = JSON.parse(String(event.data)) as CdpMessage;
        } catch {
          return;
        }

        if (msg.id !== undefined) {
          const entry = pending.get(msg.id);
          if (entry) {
            pending.delete(msg.id);
            if (msg.error) {
              entry.reject(new Error(msg.error.message ?? "CDP command failed"));
            } else {
              entry.resolve(msg.result ?? {});
            }
          }
          return;
        }

        if (
          msg.method === "Fetch.requestPaused" &&
          sessionId &&
          msg.sessionId === sessionId
        ) {
          const requestId = String(msg.params?.requestId ?? "");
          const req = msg.params?.request as { url?: string } | undefined;
          const resourceType = String(msg.params?.resourceType ?? "");
          const reqUrl = String(req?.url ?? "");

          void (async () => {
            if (!requestId || finished) return;
            if (resourceType === "Media" || resourceType === "Font") {
              await send(
                "Fetch.failRequest",
                { requestId, errorReason: "BlockedByClient" },
                sessionId,
              ).catch(() => undefined);
              return;
            }
            const allowed = await isAllowedBrowserRequest(reqUrl, dnsCache);
            if (finished) return;
            if (allowed) {
              await send(
                "Fetch.continueRequest",
                { requestId },
                sessionId,
              ).catch(() => undefined);
            } else {
              await send(
                "Fetch.failRequest",
                { requestId, errorReason: "BlockedByClient" },
                sessionId,
              ).catch(() => undefined);
            }
          })();
          return;
        }

        if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
          void captureDom();
        }
      });

      socket.addEventListener("open", () => {
        void (async () => {
          try {
            const created = await send("Target.createTarget", {
              url: "about:blank",
            });
            const targetId = String(created.targetId ?? "");
            if (!targetId) throw new Error("Failed to create browser target");

            const attached = await send("Target.attachToTarget", {
              targetId,
              flatten: true,
            });
            sessionId = String(attached.sessionId ?? "");
            if (!sessionId) throw new Error("Failed to attach to browser target");

            await send("Page.enable", {}, sessionId);
            await send("Network.enable", {}, sessionId);
            await send(
              "Network.setUserAgentOverride",
              {
                userAgent:
                  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 CiteDockRenderAudit/1.0",
              },
              sessionId,
            );
            await send(
              "Fetch.enable",
              { patterns: [{ urlPattern: "*" }] },
              sessionId,
            );

            setTimeout(() => {
              if (!domSettled && !finished) void captureDom();
            }, Math.min(9000, Math.max(2000, remaining() - 2500))).unref();

            await send("Page.navigate", { url: targetUrl.href }, sessionId);
          } catch (err) {
            fail(
              err instanceof Error
                ? err
                : new Error("CDP initialization failed"),
            );
          }
        })();
      });
    });

    return { ok: true, html: resultHtml, durationMs: Date.now() - startedAt };
  } catch (cause) {
    return {
      ok: false,
      error:
        cause instanceof Error ? cause.message : "Headless Chrome render failed",
    };
  } finally {
    clearTimeout(hardTimer);
    try {
      refs.ws?.close();
    } catch {
      // ignore close errors
    }
    if (proc && proc.exitCode === null && !proc.killed) {
      try {
        proc.kill("SIGTERM");
        const pid = proc.pid;
        setTimeout(() => {
          if (pid) {
            try {
              process.kill(pid, "SIGKILL");
            } catch {
              // already exited
            }
          }
        }, 400).unref();
      } catch {
        // ignore kill errors
      }
    }
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

export interface AnalyzeRenderGapNodeOptions {
  force?: boolean;
  timeoutMs?: number;
  chromePath?: string;
  fetcher?: FetchLike;
  findChromeBinary?: () => string | null;
  renderWithChrome?: (
    url: URL,
    chromePath: string,
    timeoutMs: number,
  ) => Promise<
    { ok: true; html: string; durationMs: number } | { ok: false; error: string }
  >;
}

const renderGapCache = new Map<
  string,
  { report: RenderGapReport; expiresAt: number }
>();
let activeBrowserRenders = 0;

export function clearRenderGapCache(): void {
  renderGapCache.clear();
}

export function getActiveBrowserRenders(): number {
  return activeBrowserRenders;
}

/**
 * Node.js 22 live render-gap analyzer: compares raw HTTP HTML fetched via
 * DNS-pinned SSRF-safe fetch against an isolated Headless Chrome CDP DOM snapshot,
 * transparently falling back to static CSR analysis when Chrome is unavailable.
 */
export async function analyzeRenderGapNode(
  input: string | URL,
  options: AnalyzeRenderGapNodeOptions = {},
): Promise<RenderGapReport> {
  const targetUrl = assertPublicUrl(input);

  const cacheKey = targetUrl.href;
  if (!options.force) {
    const cached = renderGapCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.report, cached: true };
    }
  }

  const fetcher = options.fetcher ?? createNodeSafeFetch();
  const hop = await safeFetch(targetUrl, {
    fetcher,
    accept: "text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.5",
  });
  if (!hop.response.ok) {
    await hop.response.body?.cancel().catch(() => undefined);
    throw new Error(`Failed to fetch target URL: HTTP ${hop.response.status}`);
  }
  const mime = hop.response.headers.get("content-type") ?? "";
  if (
    mime &&
    !/\b(?:text\/html|application\/xhtml\+xml|text\/plain)\b/i.test(mime)
  ) {
    await hop.response.body?.cancel().catch(() => undefined);
    throw new Error(`Target URL did not return HTML (content-type: ${mime})`);
  }
  const rawHtml = await readBoundedText(hop.response, MAX_BODY_BYTES);
  const finalUrl = assertPublicUrl(hop.finalUrl);

  const detectChrome =
    options.findChromeBinary ?? (() => findChromeBinary(options.chromePath));
  const chromePath = detectChrome();

  let renderedHtml: string | null = null;
  let renderDurationMs: number | null = null;
  let fallbackReason: string | undefined;

  if (chromePath) {
    if (activeBrowserRenders >= MAX_CONCURRENT_BROWSER_RENDERS) {
      fallbackReason =
        "Live browser concurrency cap reached; showing static CSR analysis without simulated DOM metrics.";
    } else {
      activeBrowserRenders += 1;
      try {
        const renderFn = options.renderWithChrome ?? renderWithIsolatedChrome;
        const rendered = await renderFn(
          finalUrl,
          chromePath,
          options.timeoutMs ?? RENDER_TIMEOUT_MS,
        );
        if (rendered.ok) {
          renderedHtml = rendered.html;
          renderDurationMs = rendered.durationMs;
        } else {
          fallbackReason = `Live headless Chrome render could not complete (${rendered.error}); showing static CSR analysis without simulated DOM metrics.`;
        }
      } finally {
        activeBrowserRenders = Math.max(0, activeBrowserRenders - 1);
      }
    }
  } else {
    fallbackReason =
      "No system Chrome/Chromium binary detected; showing honest static CSR risk analysis without simulated DOM metrics.";
  }

  const report = computeRenderGapReport({
    requestedUrl: targetUrl,
    finalUrl,
    rawHtml,
    renderedHtml,
    renderDurationMs,
    fallbackReason,
  });

  if (renderGapCache.size >= RENDER_CACHE_MAX_ENTRIES) {
    const oldest = renderGapCache.keys().next().value;
    if (oldest) renderGapCache.delete(oldest);
  }
  renderGapCache.set(cacheKey, {
    report,
    expiresAt: Date.now() + RENDER_CACHE_TTL_MS,
  });

  return report;
}
