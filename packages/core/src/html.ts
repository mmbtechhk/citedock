import { parse, type HTMLElement } from "node-html-parser";
import { collapseWhitespace, textUnits, utf8ByteLength } from "./text.js";

export interface Heading {
  level: number;
  text: string;
}

export interface ParsedPage {
  title: string | null;
  metaDescription: string | null;
  lang: string | null;
  canonical: string | null;
  headings: Heading[];
  jsonLdTypes: string[];
  listItems: number;
  paragraphs: string[];
  contentBlocks: string[];
  text: string;
  textBytes: number;
  textUnits: number;
  scriptBytes: number;
}

export function isExplicitlyHidden(node: HTMLElement): boolean {
  return (
    node.hasAttribute("hidden") ||
    node.getAttribute("aria-hidden")?.toLowerCase() === "true" ||
    /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)/i.test(
      node.getAttribute("style") ?? "",
    )
  );
}

function attrOf(
  root: ReturnType<typeof parse>,
  selector: string,
  attr: string,
): string | null {
  const value = root.querySelector(selector)?.getAttribute(attr)?.trim();
  return value === undefined || value === "" ? null : value;
}

function typesFrom(value: unknown): string[] {
  const type = (value as { "@type"?: unknown } | null)?.["@type"];
  if (typeof type === "string" && type.trim()) return [type.trim()];
  if (Array.isArray(type)) {
    return type
      .filter((item): item is string => typeof item === "string" && item.trim() !== "")
      .map((item) => item.trim());
  }
  return [];
}

function jsonLdTypesOf(root: ReturnType<typeof parse>): string[] {
  const types: string[] = [];
  for (const node of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed: unknown = JSON.parse(node.text);
      const visit = (value: unknown) => {
        if (Array.isArray(value)) {
          value.forEach(visit);
          return;
        }
        if (typeof value !== "object" || value === null) return;
        types.push(...typesFrom(value));
        const graph = (value as { "@graph"?: unknown })["@graph"];
        if (graph) visit(graph);
      };
      visit(parsed);
    } catch {
      // Malformed JSON-LD is ignored without aborting the audit.
    }
  }
  return types;
}

export function parseHtml(html: string): ParsedPage {
  const root = parse(html);

  const scriptBytes = root
    .querySelectorAll("script")
    .reduce((sum, node) => sum + utf8ByteLength(node.innerHTML ?? ""), 0);
  const jsonLdTypes = jsonLdTypesOf(root);

  for (const node of root.querySelectorAll("script, style, noscript, template")) {
    node.remove();
  }

  const body = root.querySelector("body");
  // Prefer <main> so nav menus and footer boilerplate cannot disguise an empty shell.
  const source = root.querySelector("main") ?? body ?? root;
  let sourceHidden = false;
  for (
    let ancestor: HTMLElement | null = source;
    ancestor;
    ancestor = ancestor.parentNode
  ) {
    if (isExplicitlyHidden(ancestor)) {
      sourceHidden = true;
      break;
    }
  }

  const content = parse(sourceHidden ? "" : source.innerHTML);
  for (const node of content.querySelectorAll("nav, footer")) {
    node.remove();
  }
  for (const node of content.querySelectorAll("[hidden], [aria-hidden], [style]")) {
    if (isExplicitlyHidden(node)) node.remove();
  }

  const text = collapseWhitespace(content.structuredText);
  const rawTitle = root.querySelector("title")?.text.trim();

  return {
    title: rawTitle === undefined || rawTitle === "" ? null : collapseWhitespace(rawTitle),
    metaDescription: attrOf(root, 'meta[name="description"]', "content"),
    lang: attrOf(root, "html", "lang"),
    canonical: attrOf(root, 'link[rel="canonical"]', "href"),
    headings: content.querySelectorAll("h1, h2, h3, h4, h5, h6").map((node) => ({
      level: Number(node.rawTagName.slice(1)),
      text: collapseWhitespace(node.text),
    })),
    jsonLdTypes,
    listItems: content.querySelectorAll("li").length,
    paragraphs: content
      .querySelectorAll("p")
      .map((node) => collapseWhitespace(node.text))
      .filter((value) => value !== ""),
    contentBlocks: content
      .querySelectorAll("p, li, dd, td, blockquote")
      .filter((node) => !node.querySelector("p, li, dd, td, blockquote"))
      .map((node) => collapseWhitespace(node.text))
      .filter(Boolean),
    text,
    textBytes: utf8ByteLength(text),
    textUnits: textUnits(text).norm,
    scriptBytes,
  };
}
