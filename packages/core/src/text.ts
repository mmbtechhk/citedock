const textEncoder = new TextEncoder();

const CJK_CHAR = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3005]/g;
const LATIN_WORD = /[A-Za-z0-9][A-Za-z0-9'’-]*/g;
const CJK_PER_WORD = 1.6;

const FULLWIDTH_DIGIT_START = 0xff10;
const FULLWIDTH_DIGIT_END = 0xff19;
const FULLWIDTH_UPPER_START = 0xff21;
const FULLWIDTH_UPPER_END = 0xff3a;
const FULLWIDTH_LOWER_START = 0xff41;
const FULLWIDTH_LOWER_END = 0xff5a;
const FULLWIDTH_TO_ASCII_OFFSET = 0xfee0;

const FULLWIDTH_SYMBOLS: Record<string, string> = {
  "％": "%",
  "＄": "$",
  "．": ".",
  "＋": "+",
  "－": "-",
  "／": "/",
  "＝": "=",
  "＠": "@",
  "＃": "#",
};

export interface TextUnits {
  cjk: number;
  latin: number;
  norm: number;
}

/**
 * Mixed CJK + Latin length metric converting CJK ideographs into equivalent Latin
 * word units so bilingual pages share one deterministic set of thresholds.
 */
export function textUnits(text: string): TextUnits {
  const cjk = (text.match(CJK_CHAR) ?? []).length;
  const latin = (text.match(LATIN_WORD) ?? []).length;
  return { cjk, latin, norm: cjk / CJK_PER_WORD + latin };
}

export function cjkRatio(text: string): number {
  const units = textUnits(text);
  const total = units.cjk + units.latin;
  return total === 0 ? 0 : units.cjk / total;
}

/** Normalizes fullwidth ASCII digits, letters, and common symbols to halfwidth 1:1. */
export function normalizeWidth(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (
      (code >= FULLWIDTH_DIGIT_START && code <= FULLWIDTH_DIGIT_END) ||
      (code >= FULLWIDTH_UPPER_START && code <= FULLWIDTH_UPPER_END) ||
      (code >= FULLWIDTH_LOWER_START && code <= FULLWIDTH_LOWER_END)
    ) {
      out += String.fromCodePoint(code - FULLWIDTH_TO_ASCII_OFFSET);
      continue;
    }
    out += FULLWIDTH_SYMBOLS[char] ?? char;
  }
  return out;
}

/** Runtime-agnostic UTF-8 byte length (works identically in Node.js and Cloudflare Workers). */
export function utf8ByteLength(text: string): number {
  return textEncoder.encode(text).byteLength;
}

/** Runtime-agnostic Uint8Array concatenation (avoids Node Buffer). */
export function concatUint8Arrays(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function collapseWhitespace(value: string): string {
  return value.replace(/[\r\n\t\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim();
}

export function truncateClean(value: string, maxLen: number): string {
  const clean = collapseWhitespace(value);
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > maxLen * 0.65 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-—–、，；：]+$/, "").trim()}…`;
}
