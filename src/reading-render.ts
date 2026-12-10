import { findRange } from "./anchor";
import { collectDomText, unwrapMarks, type DomTextIndex } from "./dom-text";
import { normRangeToRaw, paintRuns, runsWithin } from "./paint";
import type { CompressedIndex, Highlight } from "./types";

export interface ReadingRenderResult {
  index: DomTextIndex;
  placed: number;
  orphans: string[];
  ranges: Map<string, { from: number; to: number }>;
}

/** Reuses the whitespace/collapsed index across renders while text is unchanged. */
const normCache = new WeakMap<HTMLElement, CompressedIndex>();

export function renderReadingHighlights(container: HTMLElement, highlights: Highlight[]): ReadingRenderResult {
  const doc = container.ownerDocument;
  unwrapMarks(container);
  const index = collectDomText(container, normCache.get(container));
  normCache.set(container, index.norm);
  const ranges = new Map<string, { from: number; to: number }>();
  const orphans: string[] = [];
  const inputs = [];
  const budget = { remaining: 20000 };

  for (const highlight of highlights) {
    const found = findRange(index.norm, highlight.anchor, budget);
    if (!found) {
      orphans.push(highlight.id);
      continue;
    }
    const raw = normRangeToRaw(index.norm, found);
    if (raw.to <= raw.from) {
      orphans.push(highlight.id);
      continue;
    }
    ranges.set(highlight.id, raw);
    inputs.push({ id: highlight.id, color: highlight.color, from: raw.from, to: raw.to, updatedAt: highlight.updatedAt });
  }

  const runs = paintRuns(inputs);
  if (!runs.length) {
    return { index, placed: 0, orphans, ranges };
  }

  const byId = new Map(highlights.map((highlight) => [highlight.id, highlight]));

  for (const segment of index.segments) {
    const text = segment.node.nodeValue || "";
    if (!text) continue;
    const local = runsWithin(runs, segment.start, segment.end);
    if (!local.length) continue;

    const fragment = doc.createDocumentFragment();
    let cursor = 0;
    for (const run of local) {
      const start = Math.max(0, run.from - segment.start);
      const end = Math.min(text.length, run.to - segment.start);
      if (start < cursor || end <= start) continue;
      if (start > cursor) fragment.appendChild(doc.createTextNode(text.slice(cursor, start)));

      const mark = doc.createElement("mark");
      mark.className = `rm-hl rm-c-${run.color}`;
      mark.dataset.rmId = run.id;
      const highlight = byId.get(run.id);
      const note = highlight?.note?.trim();
      if (note) {
        mark.dataset.rmHasNote = "1";
        mark.setAttribute("title", note.length > 120 ? `${note.slice(0, 120)}…` : note);
      }
      mark.textContent = text.slice(start, end);
      fragment.appendChild(mark);
      cursor = end;
    }
    if (cursor < text.length) fragment.appendChild(doc.createTextNode(text.slice(cursor)));
    segment.node.parentNode?.replaceChild(fragment, segment.node);
  }

  return { index, placed: ranges.size, orphans, ranges };
}

export function findHighlightMark(container: HTMLElement, id: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`.rm-hl[data-rm-id="${CSS.escape(id)}"]`);
}