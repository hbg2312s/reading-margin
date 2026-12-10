import type { CompressedIndex, HighlightAnchor, ResolvedRange } from "./types";

const SPACE = /\s/;

export function normalizeText(input: string): string {
  return String(input || "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds a whitespace-collapsed copy of `raw` plus two-way offset maps.
 * Every run of whitespace becomes one space, so text selected across line
 * breaks in Markdown still matches the same text rendered in reading view.
 */
export function buildNormIndex(raw: string): CompressedIndex {
  const text = String(raw || "");
  const chars: string[] = [];
  const normToRaw: number[] = [];
  const rawToNorm: number[] = new Array(text.length + 1).fill(0);
  let i = 0;
  let normPos = 0;

  while (i < text.length) {
    const char = text[i];
    if (SPACE.test(char)) {
      const start = i;
      while (i < text.length && SPACE.test(text[i])) {
        rawToNorm[i] = normPos;
        i++;
      }
      chars.push(" ");
      normToRaw.push(start);
      normPos++;
      continue;
    }
    rawToNorm[i] = normPos;
    chars.push(char);
    normToRaw.push(i);
    i++;
    normPos++;
  }

  rawToNorm[text.length] = normPos;
  normToRaw.push(text.length);

  return { raw: text, norm: chars.join(""), normToRaw, rawToNorm };
}

function occurrences(haystack: string, needle: string, cap = 400): number[] {
  const found: number[] = [];
  if (!needle) return found;
  let index = haystack.indexOf(needle);
  while (index >= 0 && found.length < cap) {
    found.push(index);
    index = haystack.indexOf(needle, index + 1);
  }
  return found;
}

interface CompactIndex {
  compact: string;
  compactToNorm: number[];
}

/** Builds the whitespace-free copy once per index and reuses it across highlights. */
const compactCache = new WeakMap<CompressedIndex, CompactIndex>();

function compactIndexOf(index: CompressedIndex): CompactIndex {
  const cached = compactCache.get(index);
  if (cached) return cached;
  const compactChars: string[] = [];
  const compactToNorm: number[] = [];
  for (let i = 0; i < index.norm.length; i++) {
    if (!SPACE.test(index.norm[i])) {
      compactChars.push(index.norm[i]);
      compactToNorm.push(i);
    }
  }
  const built = { compact: compactChars.join(""), compactToNorm };
  compactCache.set(index, built);
  return built;
}

/** Shared per-render budget so a pathological long document cannot hang. */
export interface SearchBudget {
  remaining: number;
}

function commonPrefixLength(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
}

function commonSuffixLength(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a.charCodeAt(a.length - 1 - i) === b.charCodeAt(b.length - 1 - i)) i++;
  return i;
}

interface ContextScore {
  before: number;
  after: number;
  proximity: number;
}

function scoreAt(index: CompressedIndex, from: number, to: number, anchor: HighlightAnchor): ContextScore {
  const prefix = (anchor.prefix || "").toLowerCase();
  const suffix = (anchor.suffix || "").toLowerCase();
  const beforeText = index.norm.slice(Math.max(0, from - prefix.length), from).toLowerCase();
  const afterText = index.norm.slice(to, to + suffix.length).toLowerCase();
  const distance = Math.abs(from - (anchor.offset || 0));
  return {
    before: prefix ? commonSuffixLength(beforeText, prefix) : 0,
    after: suffix ? commonPrefixLength(afterText, suffix) : 0,
    proximity: Math.max(0, 30 - distance / 40),
  };
}

function pickBest(index: CompressedIndex, candidates: number[], quoteLength: number, anchor: HighlightAnchor): ResolvedRange | null {
  if (!candidates.length) return null;
  let best: { from: number; score: number; before: number; after: number } | null = null;

  for (const from of candidates) {
    const to = from + quoteLength;
    const context = scoreAt(index, from, to, anchor);
    const score = context.before * 3 + context.after * 3 + context.proximity;
    if (!best || score > best.score || (score === best.score && Math.abs(from - anchor.offset) < Math.abs(best.from - anchor.offset))) {
      best = { from, score, before: context.before, after: context.after };
    }
  }
  if (!best) return null;

  const unique = candidates.length === 1;
  const contextLength = best.before + best.after;
  if (!unique && contextLength < 6) {
    // Ambiguous without usable context: trust the creation offset, but only if
    // one candidate is clearly closer than the rest.
    const sorted = candidates
      .map((from) => ({ from, distance: Math.abs(from - anchor.offset) }))
      .sort((a, b) => a.distance - b.distance);
    if (sorted.length > 1 && sorted[0].distance + 20 < sorted[1].distance) {
      return { from: sorted[0].from, to: sorted[0].from + quoteLength, score: best.score, method: "exact" };
    }
    return null;
  }

  return { from: best.from, to: best.from + quoteLength, score: best.score, method: "exact" };
}

function compactSearch(index: CompressedIndex, quote: string, anchor: HighlightAnchor): ResolvedRange | null {
  const { compact, compactToNorm } = compactIndexOf(index);
  const quoteCompact = quote.replace(/\s+/g, "");
  if (!quoteCompact) return null;

  const starts = occurrences(compact, quoteCompact);
  const unique = starts.length === 1;
  const ranges: ResolvedRange[] = [];
  for (const start of starts) {
    const normFrom = compactToNorm[start];
    const normTo = compactToNorm[start + quoteCompact.length - 1] + 1;
    const context = scoreAt(index, normFrom, normTo, anchor);
    const contextLength = context.before + context.after;
    if (unique || contextLength >= 4) {
      ranges.push({ from: normFrom, to: normTo, score: contextLength * 3 + context.proximity, method: "compact" });
    }
  }
  ranges.sort((a, b) => b.score - a.score);
  return ranges[0] || null;
}

function diceCoefficient(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const gram = a.slice(i, i + 2);
    bigrams.set(gram, (bigrams.get(gram) || 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const gram = b.slice(i, i + 2);
    const count = bigrams.get(gram) || 0;
    if (count > 0) {
      overlap++;
      bigrams.set(gram, count - 1);
    }
  }
  return (2 * overlap) / (a.length + b.length - 2);
}

function fuzzySearch(index: CompressedIndex, quote: string, anchor: HighlightAnchor, budget?: SearchBudget): ResolvedRange | null {
  if (quote.length < 12) return null;
  const edges = [Math.min(10, Math.max(5, Math.floor(quote.length / 5))), 5, 3];
  let best: ResolvedRange | null = null;

  for (const edge of edges) {
    if (budget && budget.remaining <= 0) return best;
    if (edge >= quote.length - 2) continue;
    const head = quote.slice(0, edge);
    const tail = quote.slice(quote.length - edge);
    const headStarts = occurrences(index.norm, head);

    for (const from of headStarts) {
      if (budget) {
        if (budget.remaining <= 0) return best;
        budget.remaining--;
      }
      const tailIndex = index.norm.indexOf(tail, from + edge);
      if (tailIndex < 0) continue;
      const to = tailIndex + tail.length;
      const candidate = index.norm.slice(from, to);
      if (Math.abs(candidate.length - quote.length) > quote.length * 0.6) continue;
      const similarity = diceCoefficient(candidate.toLowerCase(), quote.toLowerCase());
      if (similarity < 0.62) continue;
      const context = scoreAt(index, from, to, anchor);
      const score = similarity * 100 + context.before + context.after;
      if (!best || score > best.score) {
        best = { from, to, score, method: "fuzzy" };
      }
    }
    if (best && best.score >= 100) break;
  }
  return best;
}

export function findRange(index: CompressedIndex, anchor: HighlightAnchor, budget?: SearchBudget): ResolvedRange | null {
  const quote = normalizeText(anchor?.quote || "");
  if (!quote) return null;

  const candidates = occurrences(index.norm, quote);
  const exact = pickBest(index, candidates, quote.length, anchor);
  if (exact) return exact;

  const compact = compactSearch(index, quote, anchor);
  if (compact) return compact;

  return fuzzySearch(index, quote, anchor, budget);
}

export interface AnchorInput {
  rawDoc: string;
  from: number;
  to: number;
  heading: string[];
}

export function createAnchor(input: AnchorInput): HighlightAnchor {
  const { rawDoc, heading } = input;
  const from = Math.max(0, Math.min(input.from, rawDoc.length));
  const to = Math.max(from, Math.min(input.to, rawDoc.length));
  const quote = normalizeText(rawDoc.slice(from, to));
  const before = normalizeText(rawDoc.slice(Math.max(0, from - 90), from));
  const after = normalizeText(rawDoc.slice(to, to + 90));
  return {
    quote,
    prefix: before.slice(-40),
    suffix: after.slice(0, 40),
    heading: Array.isArray(heading) ? heading.slice(-4) : [],
    offset: normalizeText(rawDoc.slice(0, from)).length,
    fromRaw: from,
    toRaw: to,
  };
}

export function anchorLength(index: CompressedIndex, anchor: HighlightAnchor): number {
  return normalizeText(anchor?.quote || "").length;
}