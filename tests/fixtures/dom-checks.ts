import { createAnchor, buildNormIndex, findRange } from "../../src/anchor";
import { collectDomText, headingPathAt, rawOffsetOfPoint } from "../../src/dom-text";
import { renderReadingHighlights } from "../../src/reading-render";
import type { Highlight, HighlightColor } from "../../src/types";

interface Report {
  marks: number;
  colors: string[];
  textPreserved: boolean;
  nestedMarks: number;
  reportOnTwice: number;
  orphanCount: number;
  headingPath: string[];
  headingPaths: string[][];
  orphanMarkCount: number;
  codeMarks: number;
  recolour: boolean;
}

function rangeForQuote(root: HTMLElement, quote: string): { from: number; to: number } | null {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node: Node | null;
  const all = "";
  while ((node = walker.nextNode())) nodes.push(node as Text);
  const full = nodes.map((item) => item.nodeValue || "").join("");
  const index = full.indexOf(quote);
  if (index < 0) return null;

  let offset = 0;
  let startNode: Text | null = null;
  let endNode: Text | null = null;
  let startOffset = 0;
  let endOffset = 0;
  for (const text of nodes) {
    const length = (text.nodeValue || "").length;
    if (!startNode && index < offset + length) {
      startNode = text;
      startOffset = index - offset;
    }
    if (startNode && index + quote.length <= offset + length) {
      endNode = text;
      endOffset = index + quote.length - offset;
      break;
    }
    offset += length;
  }
  if (!startNode || !endNode) return null;

  const range = doc.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  const domIndex = collectDomText(root);
  return {
    from: rawOffsetOfPoint(root, domIndex, range.startContainer, range.startOffset),
    to: rawOffsetOfPoint(root, domIndex, range.endContainer, range.endOffset),
  };
}

function makeAnchor(root: HTMLElement, quote: string): { quote: string; heading: string[]; offset: number } {
  const index = collectDomText(root);
  const range = rangeForQuote(root, quote);
  if (!range) throw new Error(`quote not found: ${quote}`);
  const anchor = createAnchor({
    rawDoc: index.docText,
    from: range.from,
    to: range.to,
    heading: headingPathAt(index.headings, range.from),
  });
  if (!anchor.quote) throw new Error(`empty anchor: ${quote}`);
  return { quote: anchor.quote, heading: anchor.heading, offset: anchor.offset };
}

const article = document.getElementById("article") as HTMLElement;
const specs: Array<{ id: string; color: HighlightColor; quote: string; note?: string }> = [
  { id: "h1", color: "red", quote: "真正让人记住的，往往不是整篇文章，而是那几句被标出来的话。", note: "这就是标色的意义" },
  { id: "h2", color: "green", quote: "标注不是摘抄，而是把阅读时的判断留在原文旁边。" },
  { id: "h3", color: "yellow", quote: "如果标注写进了原文，换一个工具就变成了负担。", note: "所以必须存到独立文件" },
  { id: "h4", color: "blue", quote: "一篇长文真正有价值的，是你读完之后仍然愿意再看一眼的地方。" },
  { id: "h5", color: "purple", quote: "const total = items.length;", note: "代码块也能标注" },
];

const highlights: Highlight[] = specs.map((spec, index) => {
  const anchor = makeAnchor(article, spec.quote);
  return {
    id: spec.id,
    color: spec.color,
    note: spec.note || "",
    createdAt: 1000 + index,
    updatedAt: 1000 + index,
    anchor: {
      ...anchor,
      prefix: "",
      suffix: "",
      fromRaw: 0,
      toRaw: 0,
    },
  };
});

const before = article.textContent || "";
renderReadingHighlights(article, highlights);
const once = document.querySelectorAll("mark.rm-hl").length;
renderReadingHighlights(article, highlights);
const twice = document.querySelectorAll("mark.rm-hl").length;

const marks = Array.from(document.querySelectorAll<HTMLElement>("mark.rm-hl"));
const colors = Array.from(new Set(marks.map((mark) => mark.className.match(/rm-c-(\w+)/)?.[1] || "")));
const nested = document.querySelectorAll("mark.rm-hl mark.rm-hl").length;
const codeMarks = Array.from(document.querySelectorAll<HTMLElement>("mark.rm-hl")).filter((mark) => mark.closest("pre")).length;

// Colour change on an existing highlight must repaint it on the next render.
const recolourClone = article.cloneNode(true) as HTMLElement;
recolourClone.id = "";
const recoloured = highlights.map((item) => (item.id === "h2" ? { ...item, color: "purple" as HighlightColor } : item));
renderReadingHighlights(recolourClone, recoloured);
const recolourMark = Array.from(recolourClone.querySelectorAll<HTMLElement>("mark.rm-hl")).find((mark) => mark.dataset.rmId === "h2");
const recolour = Boolean(recolourMark && recolourMark.className.includes("rm-c-purple"));

const textPreserved = (article.textContent || "") === before;
const headingPath = highlights[0].anchor.heading;

// Orphan handling runs on a clone so the visible page keeps every highlight.
const clone = article.cloneNode(true) as HTMLElement;
clone.id = "";
const sandbox = document.createElement("div");
sandbox.style.display = "none";
sandbox.appendChild(clone);
document.body.appendChild(sandbox);
const cloneTarget = clone.querySelector<HTMLElement>("mark[data-rm-id='h2']");
if (cloneTarget?.parentNode) cloneTarget.parentNode.replaceChild(document.createTextNode("这句话被彻底改写了。"), cloneTarget);
const orphanResult = renderReadingHighlights(clone, highlights);
const orphanCount = orphanResult.orphans.length;
const orphanMarkCount = clone.querySelectorAll("mark[data-rm-id='h2']").length;

const report: Report = {
  marks: once,
  colors,
  textPreserved,
  nestedMarks: nested,
  reportOnTwice: twice,
  orphanCount,
  headingPath,
  headingPaths: highlights.map((highlight) => highlight.anchor.heading),
  orphanMarkCount,
  codeMarks,
  recolour,
};

document.getElementById("layout-result")!.textContent = JSON.stringify(report);
document.body.dataset.ready = "1";