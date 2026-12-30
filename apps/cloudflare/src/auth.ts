import type { Env } from "./types.js";

const encoder = new TextEncoder();

export function isAuthRequired(env: Env): boolean {
  return typeof env.AUTH_TOKEN === "string" && env.AUTH_TOKEN.trim().length > 0;
}

/**
 * Constant-time string comparison using Web Crypto SHA-256 digests so token length
 * and prefix timing leaks are avoided on Cloudflare Workers.
 */
async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

export async function verifyBearerAuth(
  request: Request,
  env: Env,
): Promise<boolean> {
  if (!isAuthRequired(env)) return true;
  const expected = env.AUTH_TOKEN!.trim();
  const provided = extractBearerToken(request);
  if (!provided) return false;
  return timingSafeEqual(provided, expected);
}
