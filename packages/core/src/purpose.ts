import { parse } from "node-html-parser";
import {
  assessContent,
  genericLabel,
  hasConcreteDetail,
  overlapRatio,
} from "./content-quality.js";
import { isExplicitlyHidden, type ParsedPage } from "./html.js";
import { textUnits } from "./text.js";
import {
  PURPOSE_LABELS,
  PURPOSE_OPTIONS,
  type PagePurposeId,
  type RequestedPurpose,
} from "./types.js";

export const PAGE_PURPOSE_VERSION = "page-purpose-v1" as const;

export interface PagePurposeCriterion {
  id: string;
  label: string;
  found: boolean;
  evidence: string;
}

export interface PagePurposeAssessment {
  version: typeof PAGE_PURPOSE_VERSION;
  requested: RequestedPurpose;
  type: PagePurposeId;
  source: "detected" | "selected" | "unknown";
  reason: string;
  score: number | null;
  criteria: PagePurposeCriterion[];
  interface?: {
    controls: number;
    namedControls: number;
    actions: number;
    supported: boolean;
  };
}

export function isRequestedPurpose(value: unknown): value is RequestedPurpose {
  return PURPOSE_OPTIONS.some((option) => option.value === value);
}

/** Classifies page purpose purely from observable HTML structure and copy. */
export function assessPagePurpose(
  page: ParsedPage,
  url: URL,
  html: string,
  requested: RequestedPurpose = "auto",
): PagePurposeAssessment {
  const root = parse(html);
  for (const node of root.querySelectorAll(
    "script,style,noscript,template,[hidden]",
  )) {
    node.remove();
  }
  for (const node of root.querySelectorAll("[style],[aria-hidden]")) {
    if (isExplicitlyHidden(node)) node.remove();
  }

  const main = root.querySelector("main") ?? root.querySelector("body") ?? root;
  for (const node of main.querySelectorAll("nav,footer")) node.remove();

  const controls = main
    .querySelectorAll("input,select,textarea")
    .filter(
      (node) =>
        !/^(?:hidden|submit|button|reset|password)$/i.test(
          node.getAttribute("type") ?? "",
        ) &&
        !node.hasAttribute("disabled") &&
        !node.hasAttribute("readonly"),
    );

  const labelled = controls.filter((node) => {
    const id = node.getAttribute("id");
    const labelledBy = (node.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    let wrappingLabel = false;
    for (
      let parent = node.parentNode;
      parent && parent !== main;
      parent = parent.parentNode
    ) {
      if (parent.rawTagName?.toLowerCase() === "label" && parent.text.trim()) {
        wrappingLabel = true;
      }
    }
    return Boolean(
      node.getAttribute("aria-label")?.trim() ||
        (id &&
          main
            .querySelectorAll("label")
            .some(
              (label) => label.getAttribute("for") === id && label.text.trim(),
            )) ||
        (labelledBy.length &&
          main
            .querySelectorAll("[id]")
            .some(
              (label) =>
                labelledBy.includes(label.getAttribute("id") ?? "") &&
                label.text.trim(),
            )) ||
        wrappingLabel,
    );
  });

  const actions = main
    .querySelectorAll('button,input[type="submit"]')
    .filter(
      (node) =>
        !node.hasAttribute("disabled") &&
        (node.text.trim() || node.getAttribute("value")?.trim()),
    );

  const primary =
    page.headings.find((item) => item.level === 1)?.text ?? page.title ?? "";
  const paragraphs = page.contentBlocks.length
    ? page.contentBlocks
    : page.paragraphs;
  const body = paragraphs.join(" ") || page.text;
  const quality = assessContent(page);

  const firstCue = (pattern: RegExp) =>
    paragraphs.find((text) => textUnits(text).norm >= 8 && pattern.test(text)) ??
    "";

  const toolTopic =
    /計算|換算|檢測|檢查工具|健檢|產生器|轉換器|\b(?:calculator|converter|checker|generator|validator|checkup|auditor)\b/i.test(
      primary,
    );
  const instruction = firstCue(
    /輸入|填寫|選擇|點擊|點選|按下|\b(?:enter|input|select|choose|click|paste)\b/i,
  );
  const supported =
    toolTopic &&
    page.textUnits >= 20 &&
    labelled.length >= 2 &&
    actions.length > 0 &&
    Boolean(instruction);

  const interfaceEvidence = {
    controls: controls.length,
    namedControls: labelled.length,
    actions: actions.length,
    supported,
  };

  const articleCue = Boolean(
    main.querySelector("article") &&
      page.headings.length &&
      quality.developed.length >= 2,
  );
  const productCue = Boolean(
    firstCue(
      /規格|材質|尺寸|型號|\b(?:specifications?|material|dimensions?|model)\b/i,
    ) &&
      firstCue(/使用|適用|安裝|搭配|\b(?:use|compatible|install|requires)\b/i),
  );
  const offering = firstCue(
    /提供|服務|協助|支援|\b(?:provides?|services?|helps?|supports?|offers?)\b/i,
  );
  const audience = firstCue(
    /適合|適用|面向|中小企|\b(?:for (?:small|teams|businesses|developers|people|students|families)|suitable for|designed for)\b/i,
  );
  const brandCue =
    url.pathname === "/" &&
    !genericLabel(primary) &&
    Boolean(offering) &&
    Boolean(primary) &&
    overlapRatio(primary, page.text) >= 0.6 &&
    overlapRatio(page.title ?? primary, page.text) >= 0.6;

  const detected: PagePurposeId = supported
    ? "tool"
    : articleCue
      ? "article"
      : productCue
        ? "product"
        : brandCue
          ? "brand"
          : "unknown";
  const type = requested === "auto" ? detected : requested;

  const criteria: PagePurposeCriterion[] = [];
  const add = (
    id: string,
    label: string,
    value: boolean | string,
    missing: string,
  ) =>
    criteria.push({
      id,
      label,
      found: Boolean(value),
      evidence:
        typeof value === "string" && value
          ? value.slice(0, 180)
          : value
            ? "Observable cues detected in initial HTML."
            : missing,
    });

  const topic = Boolean(
    primary && !genericLabel(primary) && overlapRatio(primary, body) >= 0.3,
  );

  if (type === "brand") {
    add(
      "topic",
      "Brand/service topic aligns with body copy",
      topic,
      "Main heading or title does not clearly match the body copy.",
    );
    add(
      "offering",
      "Concrete service or product explanation",
      offering && quality.specificity > 0,
      "Missing specific explanation of offerings, scope, or methodology.",
    );
    add(
      "audience",
      "Target audience or use-case context",
      audience && hasConcreteDetail(audience, 8) ? audience : false,
      "Missing concrete target audience or real-world use-case cues.",
    );
  } else if (type === "product") {
    add(
      "features",
      "Product features or specifications",
      firstCue(
        /規格|材質|尺寸|容量|支援|包含|\b(?:specifications?|material|dimensions?|supports?|includes?|features?)\b/i,
      ),
      "No clear feature or specification details detected.",
    );
    add(
      "usage",
      "Usage or compatibility instructions",
      firstCue(/使用|適用|安裝|搭配|\b(?:use|compatible|install|requires)\b/i),
      "No usage, installation, or compatibility cues detected.",
    );
    add(
      "limits",
      "Scope, requirements, or delivery constraints",
      firstCue(
        /限於|限制|不包括|不支援|保固|配送|退貨|必須|\b(?:limited to|excludes?|not support|warranty|delivery|returns?|requires)\b/i,
      ),
      "No explicit scope, requirements, warranty, or delivery terms detected.",
    );
  } else if (type === "article") {
    add(
      "topic",
      "Article title aligns with body copy",
      topic,
      "Article heading or title has low overlap with main text.",
    );
    add(
      "explanation",
      "Developed explanations or concise steps",
      quality.developed.length >= 2 || quality.concise,
      "Insufficient developed explanatory sections or structured steps.",
    );
    add(
      "detail",
      "Concrete examples, conditions, or data",
      quality.detailed.length > 0 || quality.concise,
      "Missing concrete examples, conditions, procedures, or metrics.",
    );
  } else if (type === "tool") {
    add(
      "inputs",
      "Labelled interactive inputs",
      labelled.length >= 2,
      `Found ${controls.length} active inputs, only ${labelled.length} with accessible labels.`,
    );
    criteria[0].evidence = `Found ${controls.length} active controls, ${labelled.length} with accessible labels.`;
    add(
      "action",
      "Named action trigger",
      actions.length > 0,
      "No labelled submit button or action trigger found.",
    );
    add(
      "instructions",
      "Tool topic and usage instructions",
      toolTopic && instruction,
      "Missing clear tool topic heading and usage instructions.",
    );
  }

  return {
    version: PAGE_PURPOSE_VERSION,
    requested,
    type,
    source:
      requested !== "auto"
        ? "selected"
        : type === "unknown"
          ? "unknown"
          : "detected",
    reason:
      requested !== "auto"
        ? "Evaluated using explicitly selected page purpose and observable HTML evidence."
        : type === "unknown"
          ? "Using general content evaluation; specify a page purpose for tailored criteria."
          : `Detected as ${PURPOSE_LABELS[type]} from heading, copy, and HTML structure.`,
    score: criteria.length
      ? Math.round(
          (100 * criteria.filter((item) => item.found).length) / criteria.length,
        )
      : null,
    criteria,
    ...(type === "tool" ? { interface: interfaceEvidence } : {}),
  };
}

export function purposeCap(
  purpose: PagePurposeAssessment,
): { code: string; cap: number; reason: string } | null {
  if (purpose.type === "tool") {
    return {
      code: "tool-function-unverified",
      cap: 79,
      reason:
        "Interactive tool structure is present, but static HTML auditing cannot verify live execution output (max score 79).",
    };
  }
  if (purpose.score !== null && purpose.score < 80) {
    const missing = purpose.criteria
      .filter((item) => !item.found)
      .map((item) => item.label)
      .join(", ");
    return {
      code: "purpose-fit",
      cap: purpose.score < 50 ? 69 : 79,
      reason: `${PURPOSE_LABELS[purpose.type]} alignment scored ${purpose.score}/100; missing: ${missing}.`,
    };
  }
  return null;
}
