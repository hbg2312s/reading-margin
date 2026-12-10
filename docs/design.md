# Design notes

## Layers

```
Markdown note (never written by the plugin)
        │
        ├── reading view  ─ DOM text index ── wrap in <mark>
        ├── live preview  ─ CodeMirror decorations
        │
        └── sidecar JSON  reading-margin/files/<path>.md.json
```

The note is the only source of truth for text. The sidecar stores anchors, colors and
notes. Rendering is a projection of the sidecar onto whatever text the view currently
shows; deleting a sidecar leaves the note untouched.

## Anchor model

```ts
interface HighlightAnchor {
  quote: string;      // normalized plain text, whitespace collapsed
  prefix: string;     // <= 40 normalized chars before the quote
  suffix: string;     // <= 40 normalized chars after the quote
  heading: string[];  // heading path at creation
  offset: number;     // normalized document offset at creation (hint only)
  fromRaw?: number;   // raw Markdown offsets (hint only)
  toRaw?: number;
}
```

Resolution (`src/anchor.ts`):

1. Build a whitespace-collapsed copy of the document plus `norm -> raw` and
   `raw -> norm` maps (`buildNormIndex`).
2. Find every occurrence of `quote` in the normalized text.
3. Score candidates by longest common suffix of `prefix` and longest common prefix
   of `suffix`, plus a proximity bonus from `offset`. A unique occurrence is accepted
   even without context; ambiguous ones need at least 6 context characters.
4. If nothing matches (spaces differ), repeat on a space-stripped copy.
5. If still nothing (the text changed), slide a head/tail fragment over the text and
   accept the best candidate with a Dice coefficient >= 0.62.

Failing all three marks the highlight as orphaned. Orphans are reported in the
sidebar, never painted at a guessed position.

## Reading view

`renderReadingHighlights` (`src/reading-render.ts`):

1. Unwrap previous `mark.rm-hl` nodes and normalize their parents.
2. Walk the preview with a `TreeWalker`, skipping math, embeds and the plugin's
   own UI. Fenced code inside `pre` is included, so code blocks can be highlighted. Block elements and `<br>` insert a `\n`, so a selection spanning paragraphs
   still normalizes to the same text as the source.
3. Build one normalized document index and resolve every highlight against it.
4. `paintRuns` turns resolved ranges into non-overlapping runs; when ranges overlap,
   the most recently updated highlight wins.
5. Split each text node by the run boundaries and wrap the covered slices in `<mark>`.
   Text nodes are never replaced by HTML strings, so inline formatting (links, bold,
   callouts) is preserved.

Obsidian renders long notes section by section, so the post-processor schedules a
single full-document pass (30 ms debounce). Each pass has a token; a stale async load
cannot paint over a newer pass.

## Live preview

`src/live-render.ts` builds a Markdown-stripped copy of the editor document
(`buildSourceIndex`: frontmatter, fence **markers** (the code content is kept),
emphasis markers, link targets and heading prefixes removed, with a raw-offset
map). Anchors are resolved against that copy and converted back to raw editor
offsets, then added as `Decoration.mark` spans.

Decorations rebuild on doc changes after a 180 ms settle, and immediately on
`liveRefreshEffect` (store changes, settings changes, file open). Old ranges are
mapped by CodeMirror during the debounce.

## Storage

`MarginStore` (`src/store.ts`):

- sidecar path = `reading-margin/files/<note path>.json` (a visible folder, so
  Obsidian Sync carries it; hidden dot-folders are never uploaded)
- writes are debounced only for reading positions; annotation mutations write
  immediately and keep a `.bak` of the previous JSON
- cache is keyed by vault path; rename/delete events move the sidecar, deletion moves
  it to `trash/` when the setting is on
- `scanAll` walks the store and powers the "All notes" tab
- `progress/<note path>.json` holds one scroll ratio per note; a legacy single
  `progress.json` is split into these files on first read
- every annotation mutation records the note's previous highlight list; `store.undo()`
  restores it directly (writing without pushing new history), a 60-step cross-note undo

## Three-way merge (groundwork, not wired)

`src/merge.ts` holds the pure logic for reconciling two devices' sidecars against
a common base snapshot. Obsidian Sync only keeps the last writer per file, so a
plain last-write-wins silently loses one side's edits and resurrects deletions.

- a live highlight is `present` with its `updatedAt`;
- a deletion is a `tombstone` (`id -> deletedAt`) so it can propagate;
- an id absent from a side is "no opinion" and never drops data the base still had.

Rules: if both sides agree use it; if only one side changed since the base use
that change; otherwise it is a conflict resolved by the later `updatedAt` (ties
keep a present copy over a deletion) and reported in `conflicts`. It is covered by
`tests/merge.test.mjs`. It is deliberately **not wired into the store** until base
snapshots are persisted and real two-device Sync is verified.

## Sidebar

`MarginSidebarView` is a native `ItemView`. It loads the active note's sidecar, groups
by the last heading, filters by color and query, and renders notes with Obsidian's
`MarkdownRenderer`. Editing writes through the store, which invalidates and refreshes
all views of that note.

Orphan state lives in the plugin (`orphanByPath`), not in the sidebar DOM, so each
render reflects the latest document pass. Misses are only committed after a 600 ms
settle to avoid false positives while a long note is still rendering.

### Library tab

A third segment (`library`) is a reading-statistics shelf. `buildLibrary`
(`src/library.ts`) is pure: it groups `scanAll()` entries by note and, given a
`path -> PositionRecord` map, produces per-note highlight/note counts, last update,
progress ratio and last-read time. Options sort by recent / count / progress / title
(`sort`) and keep only notes with margin notes (`onlyNotes`). The view
loads positions with `store.position()` for each note before rendering. Clicking a
row opens the note with `plugin.openFile()`. Its own filters row shows the sort
selector and the with-notes toggle; the search box filters by title / quote / note / tag.

## Search

`src/search.ts` parses the sidebar query once per keystroke group: plain words
(ANDed substring), `tag:x`, `color:red` / `c:red`, or a whole-query regex
`/…/flags`. An invalid regex is reported and falls back to plain text so a
half-typed pattern never blanks the list. `matchesSearch` filters items;
`findMatches` returns non-overlapping ranges that `renderItem` wraps in
`span.rm-hit`. While a query is active the plain quote is shown instead of the
Markdown enrichment, so the hit spans stay visible.

## Re-anchoring orphans

An orphaned highlight can be moved onto new text: the sidebar badge / item menu
calls `plugin.beginReanchor(path, id)`. The next selection in the same note is
consumed by `reanchorToCapture`, which rewrites that highlight's anchor with
`store.update` and clears its orphan flag. Escape cancels. A selection in a
different note is refused with a notice.

## Undo

Every mutation records the note's previous highlight list; `store.undo()` restores
the recorded snapshots newest-first without pushing new history. A batch wraps its
loop in `store.beginHistoryGroup()` / `endHistoryGroup()`, so a multi-note delete
or a batch recolour collapses into one undo step.

## Invariants

- No call to `vault.modify`, `vault.process`, `vault.append`, `editor.replace` or
  `editor.setValue`; `tests/safety.test.mjs` fails the build if one appears.
- Only `store.ts` calls `adapter.write`, and only with `.json` paths.
- Only `export.ts` creates new vault files, and only when the user runs export.
- All DOM text is inserted with `textContent` / `createTextNode`.

## Mobile

- No Node or Electron APIs; `manifest.isDesktopOnly` is false.
- Selection toolbar is fixed to the bottom with 42 px swatches and safe-area padding.
- The sidebar is a normal `ItemView`, usable in the right drawer.
- Highlight commands are available to the mobile toolbar.
- Highlight fill colors are precomputed to `rgba()` strings at startup, so older
  WebViews without `color-mix()` still show colors.