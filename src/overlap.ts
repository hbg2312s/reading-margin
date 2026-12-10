import { buildNormIndex, createAnchor, findRange, normalizeText } from "./anchor";
import { normRangeToRaw } from "./paint";
import { normalizeTags } from "./tags";
import type { Highlight } from "./types";

export interface MergeOutcome {
  /** The full, updated list of highlights for the note. */
  highlights: Highlight[];
  /** Ids of existing highlights that were removed or trimmed. */
  removedIds: string[];
}

function sortByOffset(highlights: Highlight[]): Highlight[] {
  return highlights.slice().sort((a, b) => {
    const left = a.anchor?.offset ?? 0;
    const right = b.anchor?.offset ?? 0;
    if (left !== right) return left - right;
    return a.createdAt - b.createdAt;
  });
}

/**
 * Applies a new highlight with "overwrite" semantics, the way WeChat Reading
 * behaves when you extend a selection over an existing highlight:
 *
 * - an existing highlight fully inside the new range is absorbed (its note is
 *   carried over to the new highlight);
 * - an existing highlight that partially overlaps is trimmed to the parts the
 *   new range does not cover, keeping its own colour and note;
 * - everything else is left untouched.
 *
 * Ranges are resolved against `docText`, the same text the incoming anchor was
 * built from, so offsets are directly comparable.
 */
export function mergeNewHighlight(
  existing: Highlight[],
  incoming: Highlight,
  docText: string,
  makeId: () => string
): MergeOutcome {
  const text = docText || "";
  const norm = buildNormIndex(text);

  const resolved = findRange(norm, incoming.anchor);
  const fallbackFrom = Math.max(0, Math.min(incoming.anchor?.offset ?? 0, norm.norm.length));
  const fallbackTo = Math.max(
    fallbackFrom,
    Math.min(fallbackFrom + normalizeText(incoming.anchor?.quote || "").length, norm.norm.length)
  );
  const nf = Math.min(resolved?.from ?? fallbackFrom, resolved?.to ?? fallbackTo);
  const nt = Math.max(resolved?.from ?? fallbackFrom, resolved?.to ?? fallbackTo);

  // Degenerate selection: nothing to merge against.
  if (nt <= nf) {
    return { highlights: sortByOffset([...existing, incoming]), removedIds: [] };
  }

  const result: Highlight[] = [];
  const removedIds: string[] = [];
  let incomingNote = incoming.note || "";
  const incomingTags = normalizeTags(incoming.tags);
  let incomingPinned = Boolean(incoming.pinned);

  for (const highlight of existing) {
    const range = findRange(norm, highlight.anchor);
    if (!range) {
      // Unanchored (orphan) highlights are never trimmed by a new selection.
      result.push(highlight);
      continue;
    }
    const rf = Math.min(range.from, range.to);
    const rt = Math.max(range.from, range.to);
    if (rt <= nf || rf >= nt) {
      result.push(highlight);
      continue;
    }

    removedIds.push(highlight.id);

    if (rf >= nf && rt <= nt) {
      // Fully covered: absorb the note and tags so they are not lost.
      if (highlight.note && highlight.note.trim()) {
        incomingNote = incomingNote ? `${incomingNote}\n\n${highlight.note}` : highlight.note;
      }
      for (const tag of normalizeTags(highlight.tags)) {
        if (!incomingTags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
          incomingTags.push(tag);
        }
      }
      if (highlight.pinned) incomingPinned = true;
      continue;
    }

    // Partially covered: keep the uncovered left/right pieces with their colour.
    const pieces: Array<{ from: number; to: number }> = [];
    if (rf < nf) pieces.push({ from: rf, to: nf });
    if (rt > nt) pieces.push({ from: nt, to: rt });
    let notePlaced = false;
    for (const piece of pieces) {
      if (piece.to <= piece.from) continue;
      const raw = normRangeToRaw(norm, { from: piece.from, to: piece.to, score: 0, method: "exact" });
      if (raw.to <= raw.from) continue;
      const anchor = createAnchor({
        rawDoc: text,
        from: raw.from,
        to: raw.to,
        heading: highlight.anchor.heading || [],
      });
      if (!anchor.quote) continue;
      const note = !notePlaced && highlight.note ? highlight.note : "";
      if (note) notePlaced = true;
      result.push({
        ...highlight,
        id: makeId(),
        note,
        tags: normalizeTags(highlight.tags),
        pinned: Boolean(highlight.pinned),
        updatedAt: Date.now(),
        anchor,
      });
    }
  }

  result.push({ ...incoming, note: incomingNote, tags: incomingTags, pinned: incomingPinned });
  return { highlights: sortByOffset(result), removedIds };
}
