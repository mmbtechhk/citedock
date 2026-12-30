import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SsrfBlockedError,
  assertPublicUrl,
  isBlockedHost,
  isIPv4,
  isIPv6,
  normalizeUrl,
  validatePublicUrl,
} from "../src/index.js";

describe("url & SSRF protection", () => {
  it("parses valid IPv4 and IPv6 literals without node:net", () => {
    expect(isIPv4("93.184.216.34")).toBe(true);
    expect(isIPv4("127.0.0.1")).toBe(true);
    expect(isIPv4("256.0.0.1")).toBe(false);
    expect(isIPv4("010.0.0.1")).toBe(false);
    expect(isIPv4("example.com")).toBe(false);

    expect(isIPv6("::1")).toBe(true);
    expect(isIPv6("2606:2800:220:1:248:1893:25c8:1946")).toBe(true);
    expect(isIPv6("::ffff:127.0.0.1")).toBe(true);
    expect(isIPv6("fe80::1%en0")).toBe(false);
    expect(isIPv6("not-an-ip")).toBe(false);
  });

  it("blocks localhost, RFC1918, CGNAT, link-local, cloud metadata, internal TLDs, and non-global IPv6", () => {
    const blockedHosts = [
      "",
      "localhost",
      "localhost.",
      "sub.localhost",
      "printer.local",
      "metadata.google.internal",
      "service.internal",
      "router.home.arpa",
      "intranet",
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "127.1.2.3",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.254",
      "192.168.1.1",
      "192.0.2.1",
      "198.18.0.1",
      "203.0.113.5",
      "224.0.0.1",
      "255.255.255.255",
      "::1",
      "::",
      "[::1]",
      "fe80::1",
      "fc00::1",
      "fd12:3456:789a::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "64:ff9b::169.254.169.254",
      "2001:db8::1",
      "2001:0::1",
      "2002:7f00:0001::",
    ];
    for (const host of blockedHosts) {
      expect(isBlockedHost(host), `expected ${host} to be blocked`).toBe(true);
    }
  });

  it("allows public domains and global unicast IPs", () => {
    const publicHosts = [
      "example.com",
      "docs.citedock.dev",
      "93.184.216.34",
      "1.1.1.1",
      "2606:2800:220:1:248:1893:25c8:1946",
      "2606:4700:4700::1111",
    ];
    for (const host of publicHosts) {
      expect(isBlockedHost(host), `expected ${host} to be allowed`).toBe(false);
    }
  });

  it("normalizes schemes, strips hashes, and blocks dangerous URLs", () => {
    expect(normalizeUrl("example.com/docs#intro")?.href).toBe(
      "https://example.com/docs",
    );
    expect(validatePublicUrl("https://example.com:443/pricing")?.href).toBe(
      "https://example.com/pricing",
    );

    const invalidOrBlocked = [
      "",
      "file:///etc/passwd",
      "ftp://example.com/file",
      "javascript:alert(1)",
      "https://user:pass@example.com/",
      "https://example.com:8443/admin",
      "http://localhost/admin",
      "http://127.0.0.1/",
      "http://2130706433/",
      "http://0x7f.0.0.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::ffff:169.254.169.254]/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "https://service.local/",
    ];

    for (const raw of invalidOrBlocked) {
      expect(validatePublicUrl(raw), `expected ${raw} to be rejected`).toBeNull();
      expect(() => assertPublicUrl(raw)).toThrow(SsrfBlockedError);
    }
  });

  it("keeps universal @citedock/core free of node:* imports and Buffer usage", () => {
    const srcDir = path.resolve(import.meta.dirname, "../src");
    const files = readdirSync(srcDir).filter(
      (name) => name.endsWith(".ts") && name !== "node.ts",
    );
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const content = readFileSync(path.join(srcDir, file), "utf8");
      expect(
        content,
        `${file} must not import node:* modules (breaks Cloudflare Workers)`,
      ).not.toMatch(/from\s+["']node:/);
      expect(
        content,
        `${file} must not rely on Node Buffer (use TextEncoder/Uint8Array)`,
      ).not.toMatch(/\bBuffer\./);
    }
  });
});
