const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const BLOCKED_HOSTNAME_SUFFIX = /\.(?:local|internal|localhost|home\.arpa)$/i;
const BLOCKED_EXACT_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.goog",
]);

export class SsrfBlockedError extends Error {
  readonly input: string;

  constructor(input: string, message = "URL is invalid or points to a blocked private/internal host") {
    super(message);
    this.name = "SsrfBlockedError";
    this.input = input;
  }
}

export function parseIPv4(host: string): [number, number, number, number] | null {
  const match = IPV4_REGEX.exec(host);
  if (!match) return null;
  const parts: number[] = [];
  for (let i = 1; i <= 4; i += 1) {
    const raw = match[i];
    if (raw.length > 1 && raw.startsWith("0")) return null;
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 0 || num > 255) return null;
    parts.push(num);
  }
  return [parts[0], parts[1], parts[2], parts[3]];
}

export function isIPv4(host: string): boolean {
  return parseIPv4(host) !== null;
}

export function parseIPv6(rawHost: string): number[] | null {
  const host = rawHost.toLowerCase();
  if (!host.includes(":")) return null;
  // Reject zone IDs like fe80::1%eth0
  if (host.includes("%")) return null;

  const doubleColonParts = host.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSegment = (segment: string, allowEmbeddedV4: boolean): number[] | null => {
    if (segment === "") return [];
    const tokens = segment.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (!token) return null;
      if (token.includes(".")) {
        if (!allowEmbeddedV4 || i !== tokens.length - 1) return null;
        const v4 = parseIPv4(token);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(Number.parseInt(token, 16));
      }
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSegment(doubleColonParts[0], true);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSegment(doubleColonParts[0], false);
  const right = parseSegment(doubleColonParts[1], true);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

export function isIPv6(host: string): boolean {
  return parseIPv6(host) !== null;
}

function isBlockedIPv4(octets: [number, number, number, number]): boolean {
  const [a, b, c] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function isBlockedIPv6(groups: number[]): boolean {
  const [g0, g1] = groups;
  // Only global unicast (2000::/3) is permitted; blocks ::1, ::, fc00::/7, fe80::/10,
  // ff00::/8, ::ffff:0:0/96 (IPv4-mapped), and 64:ff9b::/96 (NAT64).
  if ((g0 & 0xe000) !== 0x2000) return true;
  // Block 6to4 (2002::/16), Teredo & IETF protocol assignments (2001:0000::/23),
  // and documentation range (2001:db8::/32).
  if (g0 === 0x2002) return true;
  if (g0 === 0x2001 && (g1 < 0x0200 || g1 === 0x0db8)) return true;
  return false;
}

/**
 * Checks whether a hostname or IP literal belongs to localhost, private RFC1918/ULA,
 * link-local / cloud metadata (169.254.169.254), internal TLDs, or invalid IPv6 ranges.
 */
export function isBlockedHost(host: string): boolean {
  const value = host
    .trim()
    .toLowerCase()
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .replace(/\.+$/, "");

  if (!value) return true;
  if (!value.includes(".") && !value.includes(":")) return true;
  if (BLOCKED_EXACT_HOSTS.has(value) || BLOCKED_HOSTNAME_SUFFIX.test(value)) {
    return true;
  }

  const ipv4 = parseIPv4(value);
  if (ipv4) return isBlockedIPv4(ipv4);

  if (value.includes(":")) {
    const ipv6 = parseIPv6(value);
    if (!ipv6) return true;
    return isBlockedIPv6(ipv6);
  }

  return false;
}

/**
 * Normalizes a user-supplied URL string into a clean HTTP(S) URL without credentials,
 * non-standard ports, or fragment hashes. Returns null if invalid.
 */
export function normalizeUrl(input: string): URL | null {
  try {
    const trimmed = input.trim();
    if (!trimmed || trimmed.length > 2048) return null;
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withScheme);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username !== "" ||
      url.password !== ""
    ) {
      return null;
    }
    if (url.port !== "" && url.port !== "80" && url.port !== "443") {
      return null;
    }
    if (!url.hostname.includes(".") && !url.hostname.includes(":")) {
      return null;
    }
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

/**
 * Validates that a URL is a well-formed public HTTP(S) URL safe against SSRF.
 * Returns the normalized URL or null when invalid or blocked.
 */
export function validatePublicUrl(input: string | URL): URL | null {
  const normalized =
    input instanceof URL ? normalizeUrl(input.href) : normalizeUrl(input);
  if (normalized === null) return null;
  if (isBlockedHost(normalized.hostname)) return null;
  return normalized;
}

/**
 * Same as `validatePublicUrl`, but throws `SsrfBlockedError` when invalid or blocked.
 */
export function assertPublicUrl(input: string | URL): URL {
  const raw = input instanceof URL ? input.href : input;
  const valid = validatePublicUrl(input);
  if (!valid) {
    throw new SsrfBlockedError(raw);
  }
  return valid;
}
