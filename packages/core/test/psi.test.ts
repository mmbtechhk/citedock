import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PsiUrlBlockedError,
  clearPsiCache,
  fetchPageSpeedCwv,
  parsePsiPayload,
  type FetchLike,
} from "../src/index.js";

const SAMPLE_PSI_PAYLOAD = {
  loadingExperience: {
    overall_category: "FAST",
    metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 1920, category: "FAST" },
      INTERACTION_TO_NEXT_PAINT: { percentile: 140, category: "FAST" },
      CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 5, category: "FAST" },
    },
  },
  lighthouseResult: {
    fetchTime: "2026-12-29T10:00:00.000Z",
    categories: {
      performance: { score: 0.91 },
      accessibility: { score: 0.96 },
      "best-practices": { score: 1.0 },
      seo: { score: 0.94 },
    },
    audits: {
      "largest-contentful-paint": { numericValue: 2100 },
      "first-contentful-paint": { numericValue: 1100 },
      "cumulative-layout-shift": { numericValue: 0.042 },
      "total-blocking-time": { numericValue: 120 },
      "speed-index": { numericValue: 2300 },
      "server-response-time": { numericValue: 320 },
      "render-blocking-resources": {
        title: "Eliminate render-blocking resources",
        score: 0.4,
        displayValue: "Potential savings of 420 ms",
        details: { type: "opportunity", overallSavingsMs: 420 },
      },
      "unused-javascript": {
        title: "Reduce unused JavaScript",
        score: 0.6,
        displayValue: "Potential savings of 85 KiB",
        details: {
          type: "opportunity",
          overallSavingsMs: 180,
          overallSavingsBytes: 87040,
        },
      },
    },
  },
};

describe("psi: Google PageSpeed Insights v5 + CrUX parser and fetcher", () => {
  beforeEach(() => {
    clearPsiCache();
  });

  it("parses Lighthouse scores, lab metrics, CrUX field metrics (CLS x100), and opportunities", () => {
    const report = parsePsiPayload(
      SAMPLE_PSI_PAYLOAD,
      "https://example.com/",
      "mobile",
      true,
    );

    expect(report.source).toBe("google_psi");
    expect(report.scores).toEqual({
      performance: 91,
      accessibility: 96,
      bestPractices: 100,
      seo: 94,
    });
    expect(report.labMetrics.lcpMs).toEqual({ value: 2100, rating: "good" });
    expect(report.labMetrics.cls).toEqual({ value: 0.042, rating: "good" });
    expect(report.fieldCrux.available).toBe(true);
    expect(report.fieldCrux.scope).toBe("url");
    expect(report.fieldCrux.cls).toBe(0.05);
    expect(report.fieldCrux.inpMs).toBe(140);
    expect(report.opportunities).toHaveLength(2);
    expect(report.opportunities[0].id).toBe("render-blocking-resources");
  });

  it("caches successful responses for 30 minutes and supports force bypass", async () => {
    const fetcher = vi.fn<FetchLike>(async () => {
      return new Response(JSON.stringify(SAMPLE_PSI_PAYLOAD), { status: 200 });
    });

    const first = await fetchPageSpeedCwv("https://example.com/", "mobile", {
      fetcher,
      apiKey: "test-key",
    });
    expect(first.cached).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const second = await fetchPageSpeedCwv("https://example.com/", "mobile", {
      fetcher,
      apiKey: "test-key",
    });
    expect(second.cached).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const forced = await fetchPageSpeedCwv("https://example.com/", "mobile", {
      fetcher,
      apiKey: "test-key",
      force: true,
    });
    expect(forced.cached).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("falls back gracefully on HTTP 429, errors (redacting API key), and network failures", async () => {
    const rateLimited = await fetchPageSpeedCwv("https://example.com/", "desktop", {
      fetcher: async () => new Response("rate limit", { status: 429 }),
    });
    expect(rateLimited.source).toBe("unavailable");
    expect(rateLimited.unavailableReason).toContain("429");

    const secretKey = "SUPER_SECRET_PSI_KEY_12345";
    const badStatus = await fetchPageSpeedCwv("https://example.com/", "mobile", {
      apiKey: secretKey,
      fetcher: async () =>
        new Response(
          JSON.stringify({ error: { message: `Invalid key ${secretKey}` } }),
          { status: 400 },
        ),
    });
    expect(badStatus.source).toBe("unavailable");
    expect(badStatus.unavailableReason).not.toContain(secretKey);
    expect(badStatus.unavailableReason).toContain("[REDACTED]");

    const networkErr = await fetchPageSpeedCwv("https://example.com/", "mobile", {
      fetcher: async () => {
        throw new Error("ECONNREFUSED");
      },
    });
    expect(networkErr.source).toBe("unavailable");
  });

  it("throws PsiUrlBlockedError on private/localhost URLs", async () => {
    await expect(fetchPageSpeedCwv("http://127.0.0.1/")).rejects.toThrow(
      PsiUrlBlockedError,
    );
  });
});
