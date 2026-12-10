import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { RangeSetBuilder, StateEffect } from "@codemirror/state";
import { editorInfoField, type MarkdownView } from "obsidian";
import { buildNormIndex } from "./anchor";
import { findRange } from "./anchor";
import { paintRuns, normRangeToRaw } from "./paint";
import { buildSourceIndex, textOffsetToRaw, type SourceIndex } from "./source-index";
import type { Highlight } from "./types";

export const liveRefreshEffect = StateEffect.define<void>();

export interface LivePreviewHost {
  highlightsFor(path: string): Highlight[] | null;
  requestHighlights(path: string): void;
  openHighlightPopover(id: string, anchor: HTMLElement): void;
}

interface CacheEntry {
  doc: string;
  path: string;
  highlights: string;
  decorations: DecorationSet;
}

function buildDecorations(view: EditorView, host: LivePreviewHost, cache: CacheEntry | null): { decorations: DecorationSet; cache: CacheEntry | null } {
  const builder = new RangeSetBuilder<Decoration>();
  let info: { file?: { path?: string } } | null = null;
  try {
    info = view.state.field(editorInfoField, false) || null;
  } catch {
    info = null;
  }
  const path = info?.file?.path;
  if (!path) return { decorations: builder.finish(), cache: null };

  const highlights = host.highlightsFor(path);
  if (!highlights) {
    host.requestHighlights(path);
    return { decorations: builder.finish(), cache: null };
  }

  const doc = view.state.doc.toString();
  const signature = highlights.map((highlight) => `${highlight.id}:${highlight.updatedAt}`).join("|");
  if (cache && cache.doc === doc && cache.path === path && cache.highlights === signature) {
    return { decorations: cache.decorations, cache };
  }

  if (!highlights.length) {
    const empty = builder.finish();
    return { decorations: empty, cache: { doc, path, highlights: signature, decorations: empty } };
  }

  const source: SourceIndex = buildSourceIndex(doc);
  const norm = buildNormIndex(source.text);
  const budget = { remaining: 20000 };
  const painted = paintRuns(
    highlights
      .map((highlight) => {
        const range = findRange(norm, highlight.anchor, budget);
        if (!range) return null;
        const raw = normRangeToRaw(norm, range);
        return { id: highlight.id, color: highlight.color, from: raw.from, to: raw.to, updatedAt: highlight.updatedAt };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => ({
        ...item,
        from: textOffsetToRaw(source, item.from),
        to: textOffsetToRaw(source, item.to),
      }))
      .filter((item) => item.to > item.from && item.to <= doc.length)
      .sort((a, b) => a.from - b.from || a.to - b.to)
  );

  const noteById = new Map(highlights.map((highlight) => [highlight.id, highlight.note]));

  for (const run of painted) {
    builder.add(
      run.from,
      run.to,
      Decoration.mark({
        class: `rm-hl rm-c-${run.color}`,
        attributes: {
          "data-rm-id": run.id,
          ...(noteById.get(run.id)?.trim() ? { "data-rm-has-note": "1" } : {}),
        },
      })
    );
  }
  const decorations = builder.finish();
  return { decorations, cache: { doc, path, highlights: signature, decorations } };
}

export function createLivePreviewExtension(host: LivePreviewHost) {
  const extension = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      cache: CacheEntry | null = null;
      timer: number | null = null;

      constructor(view: EditorView) {
        const result = buildDecorations(view, host, null);
        this.decorations = result.decorations;
        this.cache = result.cache;
      }

      update(update: ViewUpdate) {
        const refresh = update.transactions.some((transaction) =>
          transaction.effects.some((effect) => effect.is(liveRefreshEffect))
        );
        if (refresh) {
          const result = buildDecorations(update.view, host, null);
          this.decorations = result.decorations;
          this.cache = result.cache;
          return;
        }
        if (update.docChanged) {
          if (this.timer != null) window.clearTimeout(this.timer);
          const view = update.view;
          this.timer = window.setTimeout(() => {
            this.timer = null;
            if (view.contentDOM?.isConnected) view.dispatch({ effects: liveRefreshEffect.of() });
          }, 180);
        }
      }

      destroy() {
        if (this.timer != null) window.clearTimeout(this.timer);
      }
    },
    { decorations: (value: { decorations: DecorationSet }) => value.decorations }
  );

  const interactions = EditorView.domEventHandlers({
    click(event, view) {
      const target = event.target as HTMLElement | null;
      const mark = target?.closest<HTMLElement>(".rm-hl[data-rm-id]");
      if (!mark) return false;
      const id = mark.dataset.rmId;
      if (!id) return false;
      const selection = view.state.selection.main;
      if (!selection.empty) return false;
      event.preventDefault();
      host.openHighlightPopover(id, mark);
      return true;
    },
  });

  return [extension, interactions];
}

export function revealRangeInEditor(view: MarkdownView, from: number, to: number): boolean {
  const cm = (view.editor as unknown as { cm?: EditorView }).cm;
  if (!cm) return false;
  try {
    cm.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: "center" }),
    });
    return true;
  } catch {
    return false;
  }
}