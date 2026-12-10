import { baseName } from "./paths";
import type { PositionRecord, VaultHighlightEntry } from "./types";

/**
 * One row of the "Library" tab: a note that has at least one highlight, with
 * the stats a reader cares about (how many highlights and margin notes, how far
 * they got, and when they last read it). Pure data, no DOM.
 */
export interface LibraryNote {
  path: string;
  title: string;
  highlightCount: number;
  noteCount: number;
  lastUpdated: number;
  /** Scroll ratio 0..1 from the reading-position store, or null if never read. */
  progress: number | null;
  /** When the reading position was last saved, or null. */
  lastRead: number | null;
}

export type LibrarySort = "recent" | "count" | "progress" | "title";

export interface LibraryOptions {
  /** Case-insensitive filter over title, path, quote, note and tags. */
  query?: string;
  /** Which order the shelf is shown in. Defaults to "recent". */
  sort?: LibrarySort;
  /** Only keep notes that have at least one margin note. */
  onlyNotes?: boolean;
}

function matchesQuery(path: string, title: string, entries: VaultHighlightEntry[], query: string): boolean {
  if (!query) return true;
  if (title.toLowerCase().includes(query) || path.toLowerCase().includes(query)) return true;
  for (const entry of entries) {
    const highlight = entry.highlight;
    if (
      (highlight.anchor?.quote || "").toLowerCase().includes(query) ||
      (highlight.note || "").toLowerCase().includes(query) ||
      (highlight.tags || []).some((tag) => tag.toLowerCase().includes(query))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Groups highlights by note and computes per-note stats. Sorting favors notes
 * read most recently, then notes edited most recently, so the library reads
 * like a "continue reading" shelf.
 */
export function buildLibrary(
  entries: VaultHighlightEntry[],
  progress: Record<string, PositionRecord> = {},
  options: LibraryOptions = {}
): LibraryNote[] {
  const byPath = new Map<string, VaultHighlightEntry[]>();
  for (const entry of entries) {
    const list = byPath.get(entry.source);
    if (list) list.push(entry);
    else byPath.set(entry.source, [entry]);
  }

  const query = (options.query || "").trim().toLowerCase();
  const notes: LibraryNote[] = [];

  for (const [path, list] of byPath) {
    const title = baseName(path) || path;
    if (query && !matchesQuery(path, title, list, query)) continue;

    let lastUpdated = 0;
    let noteCount = 0;
    for (const entry of list) {
      const highlight = entry.highlight;
      if ((highlight.updatedAt || 0) > lastUpdated) lastUpdated = highlight.updatedAt || 0;
      if ((highlight.note || "").trim()) noteCount++;
    }

    const record = progress[path] || null;
    if (options.onlyNotes && noteCount === 0) continue;
    notes.push({
      path,
      title,
      highlightCount: list.length,
      noteCount,
      lastUpdated,
      progress: record && Number.isFinite(record.ratio) ? record.ratio : null,
      lastRead: record ? record.updatedAt : null,
    });
  }

  const sort = options.sort || "recent";
  notes.sort((a, b) => {
    if (sort === "count") {
      if (b.highlightCount !== a.highlightCount) return b.highlightCount - a.highlightCount;
      return b.lastUpdated - a.lastUpdated;
    }
    if (sort === "progress") {
      const aProgress = a.progress == null ? -1 : a.progress;
      const bProgress = b.progress == null ? -1 : b.progress;
      if (bProgress !== aProgress) return bProgress - aProgress;
      return b.lastUpdated - a.lastUpdated;
    }
    if (sort === "title") {
      return a.title.localeCompare(b.title);
    }
    const aRead = a.lastRead || 0;
    const bRead = b.lastRead || 0;
    if (bRead !== aRead) return bRead - aRead;
    return b.lastUpdated - a.lastUpdated;
  });

  return notes;
}
