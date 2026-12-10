import { buildNormIndex, normalizeText } from "./anchor";
import type { CompressedIndex } from "./types";

export interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

export interface HeadingMark {
  level: number;
  text: string;
  start: number;
  end: number;
}

export interface DomTextIndex {
  docText: string;
  segments: TextSegment[];
  headings: HeadingMark[];
  byNode: Map<Text, TextSegment>;
  norm: CompressedIndex;
}

const BLOCK_TAGS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DETAILS", "DIV", "DL", "DT",
  "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5",
  "H6", "HEADER", "HR", "LI", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "SUMMARY",
  "TABLE", "TBODY", "TD", "TFOOT", "TH", "THEAD", "TR", "UL",
]);

const SKIP_SELECTOR = [
  "script",
  "style",
  ".math",
  ".mermaid",
  ".rm-ui",
  ".rm-popover",
  ".rm-pill",
  ".rm-sidebar",
  ".frontmatter",
  ".metadata-container",
  ".copy-code-button",
  ".code-block-flair",
  ".code-block-title",
  ".collapse-indicator",
  ".heading-collapse-indicator",
  ".internal-embed",
  ".markdown-embed",
  ".tag",
  ".footnote-backref",
  ".cm-editor",
].join(",");

function isSkipped(element: Element): boolean {
  try {
    return element.matches(SKIP_SELECTOR);
  } catch {
    return false;
  }
}

export function collectDomText(root: HTMLElement, previous?: CompressedIndex): DomTextIndex {
  const doc = root.ownerDocument;
  const parts: string[] = [];
  let length = 0;
  const segments: TextSegment[] = [];
  const headings: HeadingMark[] = [];

  const push = (value: string) => {
    if (!value) return;
    parts.push(value);
    length += value.length;
  };
  const newline = () => {
    if (length > 0 && parts[parts.length - 1] !== "\n") push("\n");
  };

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue || "";
      if (!value) return;
      const text = node as Text;
      segments.push({ node: text, start: length, end: length + value.length });
      push(value);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    if (isSkipped(element)) return;
    if (element.tagName === "BR") {
      newline();
      return;
    }
    const tag = element.tagName;
    const block = BLOCK_TAGS.has(tag);
    const heading = /^H[1-6]$/.test(tag);
    if (block) newline();
    const headingStart = length;
    for (const child of Array.from(element.childNodes)) walk(child);
    if (heading) {
      headings.push({
        level: Number(tag[1]),
        text: normalizeText(element.textContent || ""),
        start: headingStart,
        end: length,
      });
    }
    if (block) newline();
  };

  walk(root);

  const docText = parts.join("");
  const byNode = new Map<Text, TextSegment>();
  for (const segment of segments) byNode.set(segment.node, segment);

  const norm = previous && previous.raw === docText ? previous : buildNormIndex(docText);
  return { docText, segments, headings, byNode, norm };
}

export function headingPathAt(headings: HeadingMark[], offset: number): string[] {
  const stack: HeadingMark[] = [];
  for (const heading of headings) {
    if (heading.start > offset) break;
    while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop();
    stack.push(heading);
  }
  return stack.map((heading) => heading.text).filter(Boolean).slice(-4);
}

/** Converts a DOM boundary point into an offset of the collected document text. */
export function rawOffsetOfPoint(root: HTMLElement, index: DomTextIndex, node: Node, offset: number): number {
  if (node.nodeType === Node.TEXT_NODE) {
    const segment = index.byNode.get(node as Text);
    if (segment) return Math.max(segment.start, Math.min(segment.start + offset, segment.end));
  }
  const doc = root.ownerDocument;
  const point = doc.createRange();
  try {
    point.setStart(node, Math.min(offset, node.nodeType === Node.TEXT_NODE ? (node.nodeValue || "").length : node.childNodes.length));
  } catch {
    return index.docText.length;
  }
  point.collapse(true);
  for (const segment of index.segments) {
    const start = doc.createRange();
    start.setStart(segment.node, 0);
    start.collapse(true);
    const comparison = point.compareBoundaryPoints(Range.START_TO_START, start);
    if (comparison <= 0) return segment.start;
  }
  return index.docText.length;
}

export function unwrapMarks(container: HTMLElement): void {
  const marks = Array.from(container.querySelectorAll<HTMLElement>("mark.rm-hl"));
  const parents = new Set<Node>();
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    parents.add(parent);
    parent.replaceChild(container.ownerDocument.createTextNode(mark.textContent || ""), mark);
  }
  for (const parent of parents) parent.normalize();
}