import { HIGHLIGHT_COLORS, type Highlight, type HighlightColor } from "./types";

/**
 * Parses a sidebar search string once per keystroke group.
 *
 * Supported forms:
 *   - plain words            → substring match, AND across words
 *   - `tag:论证`             → require that tag (repeatable)
 *   - `color:red` / `c:red`  → require that colour (repeatable)
 *   - `/pattern/flags`       → whole-query regular expression
 *
 * An invalid regex is reported in `regexError` and falls back to plain text so a
 * half-typed pattern never blanks the list.
 */
export interface SearchQuery {
  raw: string;
  regex: RegExp | null;
  regexError: string | null;
  text: string;
  tags: string[];
  colors: HighlightColor[];
}

const COLOR_KEYS = new Set<string>(HIGHLIGHT_COLORS);

export function parseSearch(raw: string): SearchQuery {
  const trimmed = (raw || "").trim();
  const query: SearchQuery = { raw: trimmed, regex: null, regexError: null, text: "", tags: [], colors: [] };
  if (!trimmed) return query;

  if (trimmed.length >= 2 && trimmed.startsWith("/")) {
    const lastSlash = trimmed.lastIndexOf("/");
    if (lastSlash > 0) {
      const pattern = trimmed.slice(1, lastSlash);
      const flags = trimmed.slice(lastSlash + 1).replace(/[^gimsuyd]/g, "");
      if (pattern) {
        try {
          query.regex = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
          return query;
        } catch (error) {
          query.regexError = String((error as Error)?.message || error);
        }
      }
    }
  }

  const words: string[] = [];
  for (const token of trimmed.split(/\s+/).filter(Boolean)) {
    const lower = token.toLowerCase();
    if (lower.startsWith("tag:") && lower.length > 4) {
      query.tags.push(lower.slice(4));
      continue;
    }
    if (lower.startsWith("color:") || lower.startsWith("c:")) {
      const value = lower.slice(lower.startsWith("color:") ? 6 : 2);
      if (COLOR_KEYS.has(value)) query.colors.push(value as HighlightColor);
      continue;
    }
    words.push(lower);
  }
  query.text = words.join(" ");
  return query;
}

function haystack(highlight: Highlight, source?: string): string {
  const tags = (highlight.tags || []).join(" ");
  const heading = (highlight.anchor?.heading || []).join(" ");
  return `${highlight.anchor?.quote || ""} ${highlight.note || ""} ${heading} ${tags} ${source || ""}`.toLowerCase();
}

export function matchesSearch(query: SearchQuery, highlight: Highlight, source?: string): boolean {
  if (query.tags.length) {
    const tags = (highlight.tags || []).map((tag) => tag.toLowerCase());
    if (!query.tags.every((tag) => tags.includes(tag))) return false;
  }
  if (query.colors.length && !query.colors.includes(highlight.color)) return false;
  if (query.regex) {
    query.regex.lastIndex = 0;
    return query.regex.test(haystack(highlight, source));
  }
  if (!query.text) return true;
  return haystack(highlight, source).includes(query.text);
}

export interface HitRange {
  start: number;
  end: number;
}

function mergeRanges(ranges: HitRange[]): HitRange[] {
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: HitRange[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ start: range.start, end: range.end });
  }
  return merged;
}

/** Ranges of `text` to wrap when showing search hits. Non-overlapping, sorted. */
export function findMatches(text: string, query: SearchQuery): HitRange[] {
  const ranges: HitRange[] = [];
  if (!text) return ranges;

  if (query.regex) {
    const flags = query.regex.flags.includes("g") ? query.regex.flags : query.regex.flags + "g";
    let re: RegExp;
    try {
      re = new RegExp(query.regex.source, flags);
    } catch {
      return ranges;
    }
    let match: RegExpExecArray | null;
    let guard = 0;
    while ((match = re.exec(text)) && guard++ < 500) {
      if (match[0].length) ranges.push({ start: match.index, end: match.index + match[0].length });
      if (match.index === re.lastIndex) re.lastIndex++;
    }
    return mergeRanges(ranges);
  }

  if (!query.text) return ranges;
  const lower = text.toLowerCase();
  for (const term of query.text.split(" ").filter(Boolean)) {
    let index = lower.indexOf(term);
    let guard = 0;
    while (index >= 0 && guard++ < 500) {
      ranges.push({ start: index, end: index + term.length });
      index = lower.indexOf(term, index + term.length);
    }
  }
  return mergeRanges(ranges);
}