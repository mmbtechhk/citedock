import { parseHtml, type ParsedPage } from "./html.js";
import { assessPagePurpose, type PagePurposeAssessment } from "./purpose.js";
import { parseRobots, type RobotsResult } from "./robots.js";
import type { RequestedPurpose, SiteFetch } from "./types.js";

export interface AuditContext {
  url: URL;
  fetch: SiteFetch;
  page: ParsedPage;
  robots: RobotsResult;
  purpose: PagePurposeAssessment;
  jsRatio: number;
}

export function buildAuditContext(
  url: URL,
  fetch: SiteFetch,
  requestedPurpose: RequestedPurpose = "auto",
): AuditContext {
  const finalUrl = new URL(fetch.finalUrl);
  const page = parseHtml(fetch.html ?? "");
  const total = page.textBytes + page.scriptBytes;
  return {
    url,
    fetch,
    page,
    robots: parseRobots(
      fetch.robotsText,
      finalUrl.pathname + finalUrl.search,
    ),
    purpose: assessPagePurpose(
      page,
      finalUrl,
      fetch.html ?? "",
      requestedPurpose,
    ),
    jsRatio: total === 0 ? 0 : page.scriptBytes / total,
  };
}
