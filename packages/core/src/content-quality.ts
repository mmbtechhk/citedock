import type { ParsedPage } from "./html.js";
import type { PagePurposeAssessment } from "./purpose.js";
import { normalizeWidth, textUnits } from "./text.js";

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "to",
  "for",
  "and",
  "or",
  "in",
  "on",
  "is",
  "with",
  "our",
  "your",
  "we",
  "us",
  "it",
  "at",
  "by",
]);

export function topicTokens(value: string): Set<string> {
  const text = normalizeWidth(value).toLowerCase();
  const tokens = (text.match(/[a-z][a-z0-9'-]+/g) ?? []).filter(
    (word) => !STOP_WORDS.has(word),
  );
  for (const run of text.match(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]{2,}/g) ?? []) {
    for (let i = 0; i < run.length - 1; i += 1) {
      tokens.push(run.slice(i, i + 2));
    }
  }
  return new Set(tokens);
}

export function overlapRatio(label: string, body: string): number {
  const left = topicTokens(label);
  const right = topicTokens(body);
  return left.size
    ? [...left].filter((token) => right.has(token)).length / left.size
    : 0;
}

export function genericLabel(label: string): boolean {
  return /^(?:home|homepage|welcome(?: to our website)?|untitled|coming soon|under construction|首頁|歡迎光臨|未命名|即將上線|建設中|我們的服務|our services)$/i.test(
    label.trim(),
  );
}

export function normalizeContent(value: string): string {
  return normalizeWidth(value)
    .toLowerCase()
    .replace(/\d+(?:[.,]\d+)*/g, "#")
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function hasConcreteDetail(value: string, minimumUnits = 20): boolean {
  let text = normalizeWidth(value);
  if (textUnits(text).norm < minimumUnits) return false;
  text = text.replace(
    /\b(?:supports? everyone|includes? everything|designed for everyone|suitable for everyone|best in the world)\b|適合所有人|支援所有需求|滿足所有需求|包含一切/gi,
    "",
  );
  return (
    /(?:[$€£¥]|HKD|TWD|USD|EUR|GBP|港幣|新台幣)\s*\d|\d[\d,.]*\s*(?:%|年|月|日|秒|分鐘|小時|天|週|公里|公尺|公斤|元|人|間|GB|MB|KB|ms|seconds?|minutes?|hours?|days?|years?|users?|customers?|pages?|bots?)\b/i.test(
      text,
    ) ||
    /\d[\d,.]*\s*(?:年|月|日|秒|分鐘|小時|天|週|公里|公尺|公斤|元|人|間)(?![a-z])/i.test(
      text,
    ) ||
    /(?:適合|適用|支援|必須|限於|不包括|例如|舉例)[^。！？]{6,}/.test(text) ||
    /(?:首先|接著|步驟|按下|點擊|點選|填寫|上傳|下載|開啟|檢查|比較|保留)[^。！？]{6,}/.test(
      text,
    ) ||
    /\b(?:suitable for|designed for|requires|supports|includes|limited to|for example|such as|click|select|upload|download)\s+[^.!?]{12,}/i.test(
      text,
    ) ||
    /\b(?:open|check|compare|preserve|review|install|configure|deploy)\s+(?:the|your|each|a)\s+[^.!?]{12,}/i.test(
      text,
    )
  );
}

export interface ContentQualityAssessment {
  unique: string[];
  developed: string[];
  detailed: string[];
  repetition: number;
  depth: number;
  specificity: number;
  diversity: number;
  concise: boolean;
  interfaceSupported: boolean;
  substantiveSentences: number;
}

export function assessContent(
  page: ParsedPage,
  purpose?: PagePurposeAssessment,
): ContentQualityAssessment {
  const blocks = page.contentBlocks.length
    ? page.contentBlocks
    : page.paragraphs.length
      ? page.paragraphs
      : [page.text];

  const paragraphs = blocks.filter((value) => textUnits(value).norm >= 8);
  const unique = [
    ...new Map(paragraphs.map((value) => [normalizeContent(value), value])).values(),
  ];
  const developed = unique.filter((value) => textUnits(value).norm >= 25);
  const detailed = unique.filter((value) => hasConcreteDetail(value));
  const detailedShare = unique.length ? detailed.length / unique.length : 0;
  const developedShare = unique.length ? developed.length / unique.length : 0;

  const sentences = paragraphs
    .flatMap((value) => value.split(/[。！？]+|(?<!\d)[.!?]+(?!\d)/))
    .filter((value) => textUnits(value).norm >= 8);
  const units = sentences.reduce((sum, value) => sum + textUnits(value).norm, 0);
  const seen = new Set<string>();
  let duplicateUnits = 0;
  for (const sentence of sentences) {
    const key = normalizeContent(sentence);
    if (seen.has(key)) duplicateUnits += textUnits(sentence).norm;
    else seen.add(key);
  }
  const repetition = units ? duplicateUnits / units : 0;

  let depth = Math.min(
    developed.length === 0
      ? 0
      : developed.length === 1
        ? 60
        : developed.length === 2
          ? 80
          : 100,
    developedShare >= 0.6
      ? 100
      : developedShare >= 0.4
        ? 80
        : developedShare >= 0.25
          ? 60
          : 30,
  );
  let specificity =
    detailed.length === 0
      ? 0
      : detailed.length >= 3 && detailedShare >= 0.5
        ? 100
        : detailed.length >= 2 && detailedShare >= 0.4
          ? 80
          : detailedShare >= 0.25
            ? 55
            : 25;
  const diversity =
    repetition >= 0.4
      ? 0
      : repetition >= 0.2
        ? 30
        : repetition >= 0.1
          ? 60
          : 100;

  const distinctSentences = [
    ...new Map(sentences.map((value) => [normalizeContent(value), value])).values(),
  ];
  const concise =
    (depth < 90 || specificity < 90) &&
    page.textUnits >= 40 &&
    page.textUnits <= 180 &&
    unique.length <= 6 &&
    repetition < 0.1 &&
    distinctSentences.length >= 3 &&
    distinctSentences.filter((value) => hasConcreteDetail(value, 8)).length >= 2;
  if (concise) {
    depth = Math.max(depth, 90);
    specificity = Math.max(specificity, 90);
  }

  const interfaceSupported =
    purpose?.type === "tool" && purpose.interface?.supported === true;
  if (interfaceSupported) {
    depth = Math.max(depth, 80);
    specificity = Math.max(specificity, 80);
  }

  return {
    unique,
    developed,
    detailed,
    repetition,
    depth,
    specificity,
    diversity,
    concise,
    interfaceSupported,
    substantiveSentences: distinctSentences.length,
  };
}

export interface ContentCapRule {
  code: string;
  cap: number;
  reason: string;
  aspect: "details" | "depth" | "repetition";
}

export function contentCaps(quality: ContentQualityAssessment): ContentCapRule[] {
  const caps: ContentCapRule[] = [];
  if (!quality.detailed.length && !quality.concise && !quality.interfaceSupported) {
    caps.push({
      code: "no-concrete-details",
      cap: 49,
      reason:
        "No sufficiently developed concrete details detected; metadata alone cannot compensate for thin claims.",
      aspect: "details",
    });
  }
  if (quality.depth < 50) {
    caps.push({
      code: "limited-explanation",
      cap: 59,
      reason: `Explanatory depth scored ${quality.depth}/100; expand substantive sections to qualify for higher grades.`,
      aspect: "depth",
    });
  }
  const support = Math.min(quality.depth, quality.specificity);
  if (support < 90) {
    caps.push({
      code: "limited-support",
      cap: support < 75 ? 69 : 79,
      reason: `Explanatory depth (${quality.depth}) and concrete specificity (${quality.specificity}) cap the score at ${support < 75 ? 69 : 79}.`,
      aspect: quality.depth < quality.specificity ? "depth" : "details",
    });
  }
  if (quality.repetition >= 0.1) {
    const cap =
      quality.repetition >= 0.4 ? 39 : quality.repetition >= 0.2 ? 59 : 79;
    caps.push({
      code: "repeated-content",
      cap,
      reason: `Approximately ${Math.round(quality.repetition * 100)}% of analyzable sentences repeat on the page (cap ${cap}).`,
      aspect: "repetition",
    });
  }
  return caps;
}

export function readinessCap(score: number): number | null {
  return score < 50 ? 59 : score < 75 ? 69 : score < 90 ? 79 : null;
}
