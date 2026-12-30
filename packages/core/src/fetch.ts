import { concatUint8Arrays } from "./text.js";
import type { FetchLike, SecurityHeadersRaw, SiteFetch } from "./types.js";
import { assertPublicUrl, isBlockedHost, validatePublicUrl } from "./url.js";

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (compatible; CiteDock/1.0; +https://github.com/mmbtechhk/citedock)";
export const DEFAULT_FETCH_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_REDIRECTS = 3;
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const LLMS_TXT_MAX_BYTES = 64 * 1024;
export const LLMS_FULL_PROBE_BYTES = 4 * 1024;

const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);

export interface SafeFetchOptions {
  fetcher?: FetchLike;
  timeoutMs?: number;
  maxRedirects?: number;
  userAgent?: string;
  accept?: string;
  headers?: Record<string, string>;
}

export interface SafeFetchResult {
  response: Response;
  finalUrl: string;
  redirectChain: string[];
}

export interface FetchSiteOptions {
  fetcher?: FetchLike;
  timeoutMs?: number;
  maxRedirects?: number;
  userAgent?: string;
  /** Explicitly probe /llms-full.txt even when not referenced in HTML or /llms.txt. */
  probeLlmsFull?: boolean;
}

export function looksLikeHtmlContent(text: string): boolean {
  const head = text.replace(/^\uFEFF/, "").trimStart().slice(0, 512);
  return (
    /^<!doctype\s+html\b/i.test(head) ||
    /^<html\b/i.test(head) ||
    /^<(?:head|body)\b/i.test(head) ||
    (/<\/html>/i.test(text) && /<body\b/i.test(text))
  );
}

/**
 * Streams a Response body up to `maxBytes` using pure Web APIs (Uint8Array + TextDecoder)
 * so it runs cleanly in both Node.js 22 and Cloudflare Workers.
 */
export async function readBoundedText(
  response: Response,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<string> {
  const body = response.body;
  if (body === null) {
    const raw = await response.text();
    const encoded = new TextEncoder().encode(raw);
    if (encoded.byteLength <= maxBytes) return raw;
    return new TextDecoder("utf-8").decode(encoded.subarray(0, maxBytes));
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const room = maxBytes - total;
      if (value.byteLength >= room) {
        chunks.push(value.subarray(0, room));
        total += room;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return new TextDecoder("utf-8").decode(concatUint8Arrays(chunks));
}

async function fetchOnceWithTimeout(
  url: string,
  fetcher: FetchLike,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetcher(url, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: controller.signal,
    });
  } catch (err) {
    if (
      (err instanceof Error && err.name === "AbortError") ||
      controller.signal.aborted
    ) {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * SSRF-safe HTTP(S) GET with manual redirect following so every hop is re-validated
 * against `validatePublicUrl` (blocking redirects to localhost, RFC1918, or cloud IMDS).
 */
export async function safeFetch(
  input: string | URL,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const start = assertPublicUrl(input);
  const fetcher: FetchLike = options.fetcher ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const headers: Record<string, string> = {
    "user-agent": options.userAgent ?? DEFAULT_USER_AGENT,
    accept:
      options.accept ??
      "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
    ...options.headers,
  };

  const redirectChain: string[] = [];
  let current = start.href;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetchOnceWithTimeout(current, fetcher, headers, timeoutMs);
    if (!REDIRECT_CODES.has(response.status)) {
      return { response, finalUrl: current, redirectChain };
    }
    const location = response.headers.get("location");
    if (!location) {
      return { response, finalUrl: current, redirectChain };
    }
    await response.body?.cancel().catch(() => undefined);

    let next: URL;
    try {
      next = new URL(location, current);
    } catch {
      throw new Error("Redirect returned an invalid URL");
    }
    if (next.protocol !== "http:" && next.protocol !== "https:") {
      throw new Error(`Redirect to unsupported protocol: ${next.protocol}`);
    }
    if (isBlockedHost(next.hostname) || validatePublicUrl(next) === null) {
      throw new Error(`Redirect to blocked host: ${next.hostname}`);
    }
    redirectChain.push(next.href);
    current = next.href;
  }

  throw new Error(`Exceeded maximum redirect limit (${maxRedirects})`);
}

export function extractSecurityHeaders(response: Response): SecurityHeadersRaw {
  return {
    strictTransportSecurity: response.headers.get("strict-transport-security"),
    contentSecurityPolicy: response.headers.get("content-security-policy"),
    xContentTypeOptions: response.headers.get("x-content-type-options"),
    xFrameOptions: response.headers.get("x-frame-options"),
  };
}

function detectsMarkdownHeader(response: Response): boolean {
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("text/markdown")) return true;
  const linkHeader = (response.headers.get("link") ?? "").toLowerCase();
  return linkHeader.includes("text/markdown") || linkHeader.includes("llms.txt");
}

function emptySecurityHeaders(): SecurityHeadersRaw {
  return {
    strictTransportSecurity: null,
    contentSecurityPolicy: null,
    xContentTypeOptions: null,
    xFrameOptions: null,
  };
}

export function emptySiteFetch(url: URL, error: string): SiteFetch {
  return {
    ok: false,
    status: null,
    finalUrl: url.href,
    html: null,
    robotsText: null,
    robotsStatus: null,
    llmsTxt: null,
    llmsTxtStatus: null,
    llmsFullTxtPresent: false,
    sitemapPresent: false,
    sitemapXml: null,
    xRobotsTag: null,
    securityHeaders: emptySecurityHeaders(),
    markdownHeaderSupported: false,
    redirectChain: [],
    error,
  };
}

async function fetchRobots(
  originUrl: URL,
  options: FetchSiteOptions,
): Promise<{ text: string | null; status: number | null }> {
  try {
    const { response } = await safeFetch(new URL("/robots.txt", originUrl), {
      fetcher: options.fetcher,
      timeoutMs: options.timeoutMs,
      maxRedirects: options.maxRedirects,
      userAgent: options.userAgent,
      accept: "text/plain,*/*;q=0.5",
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { text: null, status: response.status };
    }
    return {
      text: await readBoundedText(response, MAX_BODY_BYTES),
      status: response.status,
    };
  } catch {
    return { text: null, status: null };
  }
}

async function fetchLlmsTxt(
  originUrl: URL,
  options: FetchSiteOptions,
): Promise<{ text: string | null; status: number | null }> {
  try {
    const { response } = await safeFetch(new URL("/llms.txt", originUrl), {
      fetcher: options.fetcher,
      timeoutMs: options.timeoutMs,
      maxRedirects: options.maxRedirects,
      userAgent: options.userAgent,
      accept: "text/plain,text/markdown,*/*;q=0.5",
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { text: null, status: response.status };
    }
    const text = await readBoundedText(response, LLMS_TXT_MAX_BYTES);
    return { text: text.trim() === "" ? null : text, status: response.status };
  } catch {
    return { text: null, status: null };
  }
}

export async function probeLlmsFullTxt(
  originUrl: URL,
  options: FetchSiteOptions = {},
): Promise<boolean> {
  try {
    const { response } = await safeFetch(new URL("/llms-full.txt", originUrl), {
      fetcher: options.fetcher,
      timeoutMs: options.timeoutMs,
      maxRedirects: options.maxRedirects,
      userAgent: options.userAgent,
      accept: "text/plain,text/markdown,*/*;q=0.5",
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return false;
    }
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    if (contentType.includes("text/html")) {
      await response.body?.cancel().catch(() => undefined);
      return false;
    }
    const sample = await readBoundedText(response, LLMS_FULL_PROBE_BYTES);
    return sample.trim() !== "" && !looksLikeHtmlContent(sample);
  } catch {
    return false;
  }
}

async function fetchSitemapRoot(
  originUrl: URL,
  options: FetchSiteOptions,
): Promise<string | null> {
  try {
    const { response } = await safeFetch(new URL("/sitemap.xml", originUrl), {
      fetcher: options.fetcher,
      timeoutMs: options.timeoutMs,
      maxRedirects: options.maxRedirects,
      userAgent: options.userAgent,
      accept: "application/xml,text/xml,text/plain;q=0.8,*/*;q=0.5",
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    const text = await readBoundedText(response, 256 * 1024);
    return text.trim() === "" ? null : text;
  } catch {
    return null;
  }
}

function referencesLlmsFull(html: string | null, llmsTxt: string | null): boolean {
  return (
    (llmsTxt !== null && /\bllms-full\.txt\b/i.test(llmsTxt)) ||
    (html !== null && /\bllms-full\.txt\b/i.test(html))
  );
}

/**
 * Fetches the target page HTML along with site-level `/robots.txt`, `/llms.txt`,
 * `/sitemap.xml`, and (when referenced or requested) `/llms-full.txt`.
 */
export async function fetchSiteBundle(
  targetUrl: URL,
  options: FetchSiteOptions = {},
): Promise<SiteFetch> {
  let pageResponse: Response;
  let finalUrl: string;
  let redirectChain: string[];

  try {
    const hop = await safeFetch(targetUrl, {
      fetcher: options.fetcher,
      timeoutMs: options.timeoutMs,
      maxRedirects: options.maxRedirects,
      userAgent: options.userAgent,
    });
    pageResponse = hop.response;
    finalUrl = hop.finalUrl;
    redirectChain = hop.redirectChain;
  } catch (err) {
    return emptySiteFetch(
      targetUrl,
      err instanceof Error ? err.message : "Failed to fetch target URL",
    );
  }

  const securityHeaders = extractSecurityHeaders(pageResponse);
  if (!pageResponse.ok) {
    await pageResponse.body?.cancel().catch(() => undefined);
    return {
      ...emptySiteFetch(targetUrl, `HTTP ${pageResponse.status}`),
      status: pageResponse.status,
      finalUrl,
      securityHeaders,
      redirectChain,
    };
  }

  const html = await readBoundedText(pageResponse, MAX_BODY_BYTES);
  const xRobotsTag = pageResponse.headers.get("x-robots-tag");
  const markdownHeaderSupported = detectsMarkdownHeader(pageResponse);

  const finalUrlObj = new URL(finalUrl);
  const [robots, llms, sitemapXml] = await Promise.all([
    fetchRobots(finalUrlObj, options),
    fetchLlmsTxt(finalUrlObj, options),
    fetchSitemapRoot(finalUrlObj, options),
  ]);

  const shouldProbeFull =
    options.probeLlmsFull === true || referencesLlmsFull(html, llms.text);
  const llmsFullTxtPresent = shouldProbeFull
    ? await probeLlmsFullTxt(finalUrlObj, options)
    : false;

  return {
    ok: true,
    status: pageResponse.status,
    finalUrl,
    html,
    robotsText: robots.text,
    robotsStatus: robots.status,
    llmsTxt: llms.text,
    llmsTxtStatus: llms.status,
    llmsFullTxtPresent,
    sitemapPresent:
      sitemapXml !== null && /<(?:urlset|sitemapindex)\b/i.test(sitemapXml),
    sitemapXml,
    xRobotsTag,
    securityHeaders,
    markdownHeaderSupported,
    redirectChain,
    error: null,
  };
}
