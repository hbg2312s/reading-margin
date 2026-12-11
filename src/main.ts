import {
  MarkdownView,
  Notice,
  Platform,
  Plugin,
  TFile,
  WorkspaceLeaf,
  type MarkdownPostProcessorContext,
} from "obsidian";
import { buildNormIndex, findRange } from "./anchor";
import { buildExportMarkdown, highlightsClipboard, writeExportFile } from "./export";
import { flash } from "./ui";
import { createLivePreviewExtension, liveRefreshEffect, revealRangeInEditor } from "./live-render";
import { normRangeToRaw } from "./paint";
import { mergeNewHighlight } from "./overlap";
import { HighlightPopover } from "./popover";
import { renderReadingHighlights, findHighlightMark } from "./reading-render";
import { SelectionToolbar, type SelectionCapture } from "./selection";
import { MarginSettingTab } from "./settings-tab";
import { MarginSidebarView, MARGIN_SIDEBAR_VIEW } from "./sidebar-view";
import { buildSourceIndex, textOffsetToRaw } from "./source-index";
import { MarginStore } from "./store";
import { baseName } from "./paths";
import { notePathFromSidecar } from "./sidecar-path";
import { ConfirmModal, copyText } from "./ui";
import {
  DEFAULT_SETTINGS,
  HIGHLIGHT_COLORS,
  type Highlight,
  type HighlightColor,
  type MarginSettings,
} from "./types";
import { Translator } from "./i18n";

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `hl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const value = String(hex || "").trim();
  const short = value.match(/^#([0-9a-f]{3})$/i);
  if (short) {
    return {
      r: parseInt(short[1][0] + short[1][0], 16),
      g: parseInt(short[1][1] + short[1][1], 16),
      b: parseInt(short[1][2] + short[1][2], 16),
    };
  }
  const full = value.match(/^#?([0-9a-f]{6})$/i);
  if (full) {
    return {
      r: parseInt(full[1].slice(0, 2), 16),
      g: parseInt(full[1].slice(2, 4), 16),
      b: parseInt(full[1].slice(4, 6), 16),
    };
  }
  return null;
}

function rgba(hex: string, alpha: number, fallback: string): string {
  const color = hexToRgb(hex) || hexToRgb(fallback)!;
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${Number(alpha.toFixed(3))})`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

interface PreviewState {
  path: string;
  timer: number | null;
  orphans: Set<string>;
  orphanTimer: number | null;
  token: number;
}

export default class ReadingMarginPlugin extends Plugin {
  settings: MarginSettings = { ...DEFAULT_SETTINGS, colors: { ...DEFAULT_SETTINGS.colors } };
  translator = new Translator(DEFAULT_SETTINGS);
  store!: MarginStore;
  selection!: SelectionToolbar;
  popover!: HighlightPopover;
  marksVisible = true;
  lastColor: HighlightColor = "red";
  focusMode = false;

  private previews = new Map<HTMLElement, PreviewState>();
  private orphanByPath = new Map<string, Set<string>>();
  private scrollBound = new WeakSet<HTMLElement>();
  private scrollTimers = new WeakMap<HTMLElement, number>();
  private restored = new WeakMap<HTMLElement, string>();
  private lastMarkdownPath: string | null = null;
  private reanchor: { path: string; id: string } | null = null;

  t(key: string, vars?: Record<string, string | number>): string {
    return this.translator.t(key, vars);
  }

  colorLabel(color: HighlightColor): string {
    return this.translator.colorLabel(color);
  }

  notify(message: string): void {
    new Notice(message, 2800);
  }

  async onload(): Promise<void> {
    await this.loadSettings();
    // Obsidian Sync never uploads hidden (dot) folders, so the legacy
    // `.reading-margin` default must move to a visible folder.
    const wasLegacyDefault = this.settings.storageFolder === ".reading-margin";
    if (wasLegacyDefault) this.settings.storageFolder = "reading-margin";
    this.translator = new Translator(this.settings);
    this.lastColor = this.settings.defaultColor;
    this.applyThemeVars();

    this.store = new MarginStore(
      this.app,
      () => this.settings.storageFolder,
      () => this.settings.keepDeletedNotes,
      (path) => this.onStoreChange(path)
    );
    const migrated = await this.store.migrateFolder(".reading-margin", this.settings.storageFolder);
    if (wasLegacyDefault) await this.saveSettings();
    if (migrated) this.notify(this.t("notice.storageMigrated", { folder: this.settings.storageFolder }));
    if (this.settings.storageFolder.startsWith(".")) this.notify(this.t("notice.hiddenStorage"));

    this.popover = new HighlightPopover({
      app: this.app,
      getSettings: () => this.settings,
      getLanguage: () => this.translator.lang,
      translate: (key, vars) => this.t(key, vars),
      colorLabel: (color) => this.colorLabel(color),
      updateHighlight: (path, id, patch) => this.updateHighlight(path, id, patch),
      removeHighlight: (path, id) => this.deleteHighlight(path, id),
      notify: (message) => this.notify(message),
    });

    this.selection = new SelectionToolbar({
      app: this.app,
      getSettings: () => this.settings,
      translate: (key) => this.t(key),
      colorLabel: (color) => this.colorLabel(color),
      getActiveColor: () => this.lastColor,
      createHighlightFromCapture: (capture, color, openNote) =>
        void this.createHighlightFromCapture(capture, color, openNote),
      reanchorToCapture: (capture) => this.reanchorToCapture(capture),
      notify: (message) => this.notify(message),
    });

    this.registerView(MARGIN_SIDEBAR_VIEW, (leaf) => new MarginSidebarView(leaf, this));
    this.addRibbonIcon("highlighter", this.t("sidebar.title"), () => void this.openSidebar());
    this.addSettingTab(new MarginSettingTab(this.app, this));

    this.registerMarkdownPostProcessor((element, context) => this.onMarkdownRendered(element, context));
    this.registerEditorExtension(createLivePreviewExtension(this));
    this.registerDomEvent(document, "click", (event) => this.onDocumentClick(event));
    this.registerDomEvent(document, "keydown", (event) => {
      if ((event as KeyboardEvent).key === "Escape" && this.reanchor) this.cancelReanchor();
    });

    // obsidian://reading-margin?path=...&id=... — return to a passage from
    // exported notes or external links (idea borrowed from yh-InkLight).
    this.registerObsidianProtocolHandler("reading-margin", (params) => {
      const decode = (value?: string) => {
        if (!value) return "";
        try {
          return decodeURIComponent(value);
        } catch {
          return value;
        }
      };
      const path = decode(params.path || params.file);
      const id = decode(params.id);
      if (path && id) void this.jumpToHighlight(path, id);
      else if (path) void this.openFile(path);
    });

    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.onActiveLeafChange()));
    this.registerEvent(this.app.workspace.on("file-open", (file) => this.onFileOpen(file)));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.onLayoutChange()));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFile) || file.extension !== "md") return;
        void this.store.handleRename(file, oldPath).then(() => {
          this.orphanByPath.delete(oldPath);
          void this.refreshPreviews(file.path);
          this.refreshEditors(file.path);
          void this.refreshSidebar(file.path);
        });
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof TFile && file.extension === "md") {
          void this.store.handleDelete(file.path).then(() => {
            this.orphanByPath.delete(file.path);
            void this.refreshSidebar(this.activeFilePath());
          });
          return;
        }
        this.onSidecarChanged(file.path);
      })
    );
    this.registerEvent(this.app.vault.on("modify", (file) => this.onSidecarChanged(file.path)));
    this.registerEvent(this.app.vault.on("create", (file) => this.onSidecarChanged(file.path)));

    this.registerCommands();
    this.app.workspace.onLayoutReady(() => {
      void this.refreshAllViews(true);
      this.onActiveLeafChange();
    });
  }

  onunload(): void {
    this.selection?.destroy();
    this.popover?.destroy();
    document.body.classList.remove("rm-hide-marks");
    document.body.classList.remove("rm-focus-mode");
    void this.store?.flushProgress();
  }

  toggleMarksVisible(): boolean {
    this.marksVisible = !this.marksVisible;
    document.body.classList.toggle("rm-hide-marks", !this.marksVisible);
    return this.marksVisible;
  }

  toggleFocusMode(): boolean {
    this.focusMode = !this.focusMode;
    document.body.classList.toggle("rm-focus-mode", this.focusMode);
    return this.focusMode;
  }

  openSettingsTab(): void {
    const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
    if (!setting) return;
    setting.open();
    setting.openTabById(this.manifest.id);
  }

  private registerCommands(): void {
    const add = (
      id: string,
      name: string,
      callback: () => void | Promise<void>
    ) => this.addCommand({ id: `reading-margin-${id}`, name, callback: () => void callback() });

    add("highlight", this.t("cmd.highlight"), () => this.highlightCurrentSelection(this.settings.defaultColor));
    for (const color of HIGHLIGHT_COLORS) {
      add(`highlight-${color}`, this.t(`cmd.${color}`), () => this.highlightCurrentSelection(color));
    }
    add("sidebar", this.t("cmd.sidebar"), () => this.openSidebar());
    add("next", this.t("cmd.next"), () => this.jumpRelative(1));
    add("prev", this.t("cmd.prev"), () => this.jumpRelative(-1));
    add("export", this.t("cmd.export"), () => this.exportCurrentNote());
    add("copy", this.t("cmd.copy"), () => this.copyCurrentHighlights());
    add("clear", this.t("cmd.clear"), () => this.clearCurrentNote());
    add("undo-delete", this.t("cmd.undo"), () => this.undoDelete());
    add("position", this.t("cmd.position"), () => this.returnToPosition());
    add("toggle-marks", this.t("cmd.toggleMarks"), () => { this.toggleMarksVisible(); });
    add("focus", this.t("cmd.focus"), () => { this.toggleFocusMode(); });
  }

  // ---------- Settings & theme ----------

  async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as Partial<MarginSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(data || {}),
      colors: { ...DEFAULT_SETTINGS.colors, ...((data && data.colors) || {}) },
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.translator.setSettings(this.settings);
  }

  applyThemeVars(): void {
    const body = document.body;
    body.classList.add("rm-enabled");
    body.classList.toggle("rm-style-underline", this.settings.style === "underline");
    const alpha = Math.max(0.05, Math.min(0.9, this.settings.fillOpacity));
    body.style.setProperty("--rm-opacity", `${Math.round(alpha * 100)}%`);
    for (const color of HIGHLIGHT_COLORS) {
      const value = this.settings.colors[color] || DEFAULT_SETTINGS.colors[color];
      body.style.setProperty(`--rm-${color}`, value);
      body.style.setProperty(`--rm-${color}-fill`, rgba(value, alpha, DEFAULT_SETTINGS.colors[color]));
      body.style.setProperty(
        `--rm-${color}-fill-strong`,
        rgba(value, Math.min(1, alpha + 0.25), DEFAULT_SETTINGS.colors[color])
      );
    }
  }

  activeFilePath(): string | null {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (view?.file?.path) this.lastMarkdownPath = view.file.path;
    return this.lastMarkdownPath;
  }

  // ---------- Reading view rendering ----------

  private onMarkdownRendered(element: HTMLElement, context: MarkdownPostProcessorContext): void {
    const preview = element.closest<HTMLElement>(".markdown-preview-view");
    if (!preview) return;
    this.schedulePreview(preview, context.sourcePath);
  }

  private schedulePreview(preview: HTMLElement, path: string): void {
    const state = this.ensurePreviewState(preview, path);
    state.path = path;
    if (state.timer != null) window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => {
      state.timer = null;
      void this.renderPreview(preview, path);
    }, 30);
  }

  private ensurePreviewState(preview: HTMLElement, path: string): PreviewState {
    let state = this.previews.get(preview);
    if (!state) {
      state = { path, timer: null, orphans: new Set(), orphanTimer: null, token: 0 };
      this.previews.set(preview, state);
    }
    if (!this.scrollBound.has(preview)) {
      this.scrollBound.add(preview);
      preview.addEventListener("scroll", () => this.onPreviewScroll(preview), { passive: true });
    }
    return state;
  }

  async renderPreview(preview: HTMLElement, path: string): Promise<void> {
    if (!preview.isConnected) {
      this.previews.delete(preview);
      return;
    }
    const state = this.ensurePreviewState(preview, path);
    state.path = path;
    const token = ++state.token;

    let highlights = this.store.highlightsFor(path);
    if (highlights === null) {
      if (!this.store.isKnown(path)) {
        const data = await this.store.load(path);
        if (token !== state.token || !preview.isConnected) return;
        highlights = data ? data.highlights : [];
      } else {
        highlights = [];
      }
    }
    if (token !== state.token || !preview.isConnected) return;

    const result = renderReadingHighlights(preview, highlights);
    if (result.index.docText.trim().length === 0) return;
    state.orphans = new Set(result.orphans);
    const next = state.orphans;
    const applyOrphans = () => {
      if (token !== state.token) return;
      const previous = this.orphanByPath.get(path) || new Set<string>();
      const changed = previous.size !== next.size || Array.from(next).some((id) => !previous.has(id));
      if (!next.size) this.orphanByPath.delete(path);
      else this.orphanByPath.set(path, next);
      if (changed) void this.getSidebarView()?.refresh();
    };

    if (state.orphanTimer != null) {
      window.clearTimeout(state.orphanTimer);
      state.orphanTimer = null;
    }
    // Obsidian renders long notes section by section. A miss during a partial
    // render must not mark a highlight as broken, so misses wait for a settle.
    if (!next.size) {
      applyOrphans();
    } else {
      state.orphanTimer = window.setTimeout(() => {
        state.orphanTimer = null;
        applyOrphans();
      }, 600);
    }
  }

  async refreshPreviews(path?: string): Promise<void> {
    for (const [preview, state] of Array.from(this.previews.entries())) {
      if (!preview.isConnected) {
        this.previews.delete(preview);
        continue;
      }
      if (path && state.path !== path) continue;
      await this.renderPreview(preview, state.path);
    }
  }

  private onLayoutChange(): void {
    void this.refreshVisiblePreviews();
  }

  private async refreshVisiblePreviews(): Promise<void> {
    const seen = new Set<HTMLElement>();
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof MarkdownView) || !view.file) return;
      const preview = view.containerEl.querySelector<HTMLElement>(".markdown-preview-view");
      if (!preview) return;
      seen.add(preview);
      this.schedulePreview(preview, view.file.path);
      if (this.settings.rememberPosition && view.getMode() === "preview") this.restorePosition(preview, view.file.path);
    });
    for (const preview of Array.from(this.previews.keys())) {
      if (!seen.has(preview) && !preview.isConnected) this.previews.delete(preview);
    }
  }

  async refreshAllViews(force = false): Promise<void> {
    if (force) this.store.invalidateAll();
    this.applyThemeVars();
    await this.refreshPreviews();
    this.refreshEditors();
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }

  private refreshEditors(path?: string): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof MarkdownView) || !view.file) return;
      if (path && view.file.path !== path) return;
      const cm = (view.editor as unknown as { cm?: { dispatch: (spec: unknown) => void } }).cm;
      if (cm) {
        try {
          cm.dispatch({ effects: liveRefreshEffect.of(undefined) });
        } catch {
          // A closing editor may reject a late refresh.
        }
      }
    });
  }

  private onStoreChange(path?: string): void {
    if (path) {
      this.orphanByPath.delete(path);
      void this.refreshPreviews(path);
      this.refreshEditors(path);
    } else {
      void this.refreshPreviews();
      this.refreshEditors();
    }
    void this.refreshSidebar(path);
  }

  /** A sidecar changed outside this instance (sync, external editor, another window). */
  private onSidecarChanged(filePath: string): void {
    const notePath = notePathFromSidecar(this.settings.storageFolder, filePath);
    if (!notePath) return;
    if (this.store.wasRecentlyWritten(notePath)) return;
    this.store.clearNoteCache(notePath);
    this.orphanByPath.delete(notePath);
    void this.refreshPreviews(notePath);
    this.refreshEditors(notePath);
    void this.refreshSidebar(notePath);
  }

  resetStore(): void {
    this.store.clearCache();
    this.orphanByPath.clear();
    void this.refreshAllViews(true);
    void this.getSidebarView()?.refresh();
  }

  private onDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const mark = target.closest<HTMLElement>(".rm-hl[data-rm-id]");
    if (!mark) return;
    if (mark.closest(".cm-editor")) return;
    if (mark.closest(".rm-ui")) return;
    const preview = mark.closest<HTMLElement>(".markdown-preview-view");
    if (!preview) return;
    const state = this.previews.get(preview);
    const path = state?.path || this.activeFilePath();
    const id = mark.dataset.rmId;
    if (!path || !id) return;
    void this.openPopoverById(path, id, mark);
    const sidebar = this.getSidebarView();
    if (sidebar) {
      sidebar.setFilePath(path);
      window.setTimeout(() => sidebar.scrollToItem(id), 220);
    }
  }

  private async openPopoverById(path: string, id: string, anchor: HTMLElement | null): Promise<void> {
    const data = await this.store.load(path);
    const highlight = data?.highlights.find((item) => item.id === id);
    if (!highlight) return;
    this.popover.open(path, highlight, anchor);
  }

  // ---------- Live preview host ----------

  highlightsFor(path: string): Highlight[] | null {
    return this.store.highlightsFor(path);
  }

  requestHighlights(path: string): void {
    if (this.store.isKnown(path)) return;
    void this.store.load(path).then(() => this.refreshEditors(path));
  }

  openHighlightPopover(id: string, anchor: HTMLElement): void {
    const path = this.activeFilePath();
    if (!path) return;
    void this.openPopoverById(path, id, anchor);
  }

  // ---------- Creating / editing highlights ----------

  private async highlightCurrentSelection(color: HighlightColor): Promise<void> {
    const capture = this.selection.captureSilently();
    if (!capture) {
      this.notify(this.t("notice.noSelection"));
      return;
    }
    await this.createHighlightFromCapture(capture, color, false);
  }

  async createHighlightFromCapture(capture: SelectionCapture, color: HighlightColor, openNote: boolean): Promise<void> {
    if (this.reanchorToCapture(capture)) return;
    const now = Date.now();
    this.lastColor = color;
    const incoming: Highlight = {
      id: newId(),
      color,
      note: "",
      tags: [],
      createdAt: now,
      updatedAt: now,
      anchor: capture.anchor,
    };
    let highlight = incoming;
    try {
      const existing = (await this.store.load(capture.file.path))?.highlights || [];
      const outcome = mergeNewHighlight(existing, incoming, capture.docText, newId);
      await this.store.replaceAll(capture.file.path, outcome.highlights);
      highlight = outcome.highlights.find((item) => item.id === incoming.id) || incoming;
      if (outcome.removedIds.length) {
        this.notify(this.t("notice.merged", { count: outcome.removedIds.length }));
      }
    } catch (error) {
      console.error("[Reading Margin] Could not save highlight", error);
      this.notify(this.t("notice.failed"));
      return;
    }
    this.notify(this.t("notice.highlighted", { color: this.colorLabel(color) }));

    if (openNote || this.settings.autoOpenSidebar) await this.openSidebar();
    if (openNote) {
      await sleep(120);
      const preview = capture.mode === "reading"
        ? this.app.workspace.getActiveViewOfType(MarkdownView)?.containerEl.querySelector<HTMLElement>(".markdown-preview-view")
        : null;
      const mark = preview ? findHighlightMark(preview, highlight.id) : null;
      this.popover.open(capture.file.path, highlight, mark, capture.rect as DOMRect, true);
    }
  }

  /** Enters "re-anchor" mode: the next selection in `path` is moved onto `id`. */
  beginReanchor(path: string, id: string): void {
    this.reanchor = { path, id };
    this.notify(this.t("notice.reanchorStart"));
  }

  cancelReanchor(): void {
    if (!this.reanchor) return;
    this.reanchor = null;
    this.notify(this.t("notice.reanchorCancel"));
  }

  /** Consumes a capture to move an orphaned highlight's anchor. Returns true if handled. */
  reanchorToCapture(capture: SelectionCapture): boolean {
    const target = this.reanchor;
    if (!target) return false;
    if (capture.file.path !== target.path) {
      this.notify(this.t("notice.reanchorWrongNote"));
      return true;
    }
    this.reanchor = null;
    const path = target.path;
    const id = target.id;
    void this.store.update(path, id, { anchor: capture.anchor }).then((updated) => {
      if (!updated) {
        this.notify(this.t("notice.reanchorFail"));
        return;
      }
      this.orphanByPath.delete(path);
      this.notify(this.t("notice.reanchored"));
    });
    return true;
  }

  async updateHighlight(path: string, id: string, patch: Partial<Highlight>): Promise<void> {
    const updated = await this.store.update(path, id, patch);
    if (updated && patch.color) this.recolorMarks(path, id, patch.color);
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }

  /** Repaints existing marks of a highlight immediately so a colour change is
   *  visible in reading view / live preview without waiting for a full pass. */
  private recolorMarks(path: string, id: string, color: HighlightColor): void {
    const alpha = Math.max(0.05, Math.min(0.9, this.settings.fillOpacity));
    const value = this.settings.colors[color] || DEFAULT_SETTINGS.colors[color];
    const fill = rgba(value, alpha, DEFAULT_SETTINGS.colors[color]);
    const strong = rgba(value, Math.min(1, alpha + 0.25), DEFAULT_SETTINGS.colors[color]);
    const paint = () => {
      this.app.workspace.iterateAllLeaves((leaf) => {
        const view = leaf.view;
        if (!(view instanceof MarkdownView) || view.file?.path !== path) return;
        const marks = view.containerEl.querySelectorAll<HTMLElement>(`.rm-hl[data-rm-id="${CSS.escape(id)}"]`);
        for (const mark of Array.from(marks)) {
          for (const other of HIGHLIGHT_COLORS) mark.classList.remove(`rm-c-${other}`);
          mark.classList.add(`rm-c-${color}`);
          // Inline vars win over class rules and survive a later re-render.
          mark.style.setProperty("--rm-c", value);
          mark.style.setProperty("--rm-c-fill", fill);
          mark.style.setProperty("--rm-c-fill-strong", strong);
        }
      });
    };
    paint();
    window.setTimeout(paint, 120);
    window.setTimeout(paint, 450);
  }

  async deleteHighlight(path: string, id: string): Promise<void> {
    await this.store.remove(path, id);
    this.showUndoNotice(this.t("notice.deletedOne"));
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }

  /** Deletes several highlights (sidebar batch mode) and records one undo step. */
  async deleteHighlights(entries: Array<{ path: string; id: string }>): Promise<void> {
    const byPath = new Map<string, Set<string>>();
    for (const entry of entries) {
      const set = byPath.get(entry.path);
      if (set) set.add(entry.id);
      else byPath.set(entry.path, new Set([entry.id]));
    }
    const removed: Array<{ path: string; highlight: Highlight }> = [];
    this.store.beginHistoryGroup();
    try {
      for (const [path, ids] of byPath) {
        const data = await this.store.load(path);
        if (!data) continue;
        for (const highlight of data.highlights) if (ids.has(highlight.id)) removed.push({ path, highlight });
        const next = data.highlights.filter((highlight) => !ids.has(highlight.id));
        await this.store.replaceAll(path, next);
      }
    } finally {
      this.store.endHistoryGroup();
    }
    if (removed.length) {
      this.showUndoNotice(this.t("notice.deleted", { count: removed.length }));
    } else {
      this.notify(this.t("notice.highlightRemoved"));
    }
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }

  async undoDelete(): Promise<void> {
    const paths = await this.store.undo();
    if (!paths.length) {
      this.notify(this.t("notice.nothingToUndo"));
      return;
    }
    this.notify(this.t("notice.undoneStep"));
  }

  private showUndoNotice(message: string): void {
    const notice = new Notice(message, 8000);
    const el = (notice as unknown as { containerEl?: HTMLElement; noticeEl?: HTMLElement }).containerEl
      || (notice as unknown as { noticeEl?: HTMLElement }).noticeEl;
    if (!el) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-undo-btn";
    button.textContent = this.t("action.undo");
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      notice.hide();
      void this.undoDelete();
    });
    el.appendChild(button);
  }

  isOrphan(path: string, id: string): boolean {
    return this.orphanByPath.get(path)?.has(id) || false;
  }

  hoverHighlight(path: string, id: string, on: boolean): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof MarkdownView) || view.file?.path !== path) return;
      for (const element of Array.from(view.containerEl.querySelectorAll<HTMLElement>(`[data-rm-id="${CSS.escape(id)}"]`))) {
        element.classList.toggle("rm-hover", on);
      }
    });
  }

  // ---------- Sidebar ----------

  async openSidebar(): Promise<void> {
    const existing = this.getSidebarView();
    if (existing) {
      this.app.workspace.revealLeaf(existing.leaf);
      existing.setFilePath(this.activeFilePath());
      return;
    }
    const leaf: WorkspaceLeaf | null = this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: MARGIN_SIDEBAR_VIEW, active: true });
    this.app.workspace.revealLeaf(leaf);
    const view = leaf.view;
    if (view instanceof MarginSidebarView) view.setFilePath(this.activeFilePath());
  }

  getSidebarView(): MarginSidebarView | null {
    for (const leaf of this.app.workspace.getLeavesOfType(MARGIN_SIDEBAR_VIEW)) {
      if (leaf.view instanceof MarginSidebarView) return leaf.view;
    }
    return null;
  }

  private async refreshSidebar(path: string | null): Promise<void> {
    const sidebar = this.getSidebarView();
    if (!sidebar) return;
    sidebar.setFilePath(path);
    await sidebar.refresh();
  }

  private onActiveLeafChange(): void {
    const path = this.activeFilePath();
    const sidebar = this.getSidebarView();
    if (sidebar) sidebar.setFilePath(path);
    this.selection?.hide();
    this.popover?.close();
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (view?.file && view.getMode() === "preview") {
      const preview = view.containerEl.querySelector<HTMLElement>(".markdown-preview-view");
      if (preview) {
        this.ensurePreviewState(preview, view.file.path);
        this.restorePosition(preview, view.file.path);
      }
    }
  }

  private onFileOpen(file: TFile | null): void {
    const path = file?.path ?? null;
    if (path) this.lastMarkdownPath = path;
    else this.lastMarkdownPath = null;
    const sidebar = this.getSidebarView();
    if (sidebar) sidebar.setFilePath(path);
    if (!path || !this.settings.rememberPosition) return;
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || view.getMode() !== "preview") return;
    const preview = view.containerEl.querySelector<HTMLElement>(".markdown-preview-view");
    if (preview) {
      this.ensurePreviewState(preview, path);
      this.restorePosition(preview, path);
    }
  }

  // ---------- Reading position ----------

  private onPreviewScroll(preview: HTMLElement): void {
    if (!this.settings.rememberPosition) return;
    const existing = this.scrollTimers.get(preview);
    if (existing != null) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      this.scrollTimers.delete(preview);
      const state = this.previews.get(preview);
      if (!state?.path) return;
      const max = preview.scrollHeight - preview.clientHeight;
      if (max <= 0) return;
      void this.store.setPosition(state.path, preview.scrollTop / max);
    }, 600);
    this.scrollTimers.set(preview, timer);
  }

  private restorePosition(preview: HTMLElement, path: string): void {
    if (!this.settings.rememberPosition) return;
    if (this.restored.get(preview) === path) return;
    this.restored.set(preview, path);
    const apply = async (attempt: number): Promise<void> => {
      if (!preview.isConnected) return;
      const position = await this.store.position(path);
      if (!position || position.ratio <= 0.02) return;
      const max = preview.scrollHeight - preview.clientHeight;
      if (max < 200) {
        if (attempt < 3) window.setTimeout(() => {
          void apply(attempt + 1);
        }, 700);
        return;
      }
      preview.scrollTop = position.ratio * max;
      this.schedulePositionCorrection(preview, position.ratio);
    };
    window.setTimeout(() => {
      void apply(0);
    }, 500);
  }

  /**
   * Images load after the first restore, changing scrollHeight. Re-apply the
   * saved ratio when layout settles, but stop as soon as the reader scrolls.
   */
  private schedulePositionCorrection(preview: HTMLElement, ratio: number): void {
    let done = false;
    const timers: number[] = [];
    const listeners: Array<{ type: string; handler: EventListener }> = [];
    const cleanup = () => {
      if (done) return;
      done = true;
      for (const timer of timers) window.clearTimeout(timer);
      for (const listener of listeners) preview.removeEventListener(listener.type, listener.handler, true);
    };
    const correct = () => {
      if (done || !preview.isConnected) return;
      const max = preview.scrollHeight - preview.clientHeight;
      if (max <= 0) return;
      const want = ratio * max;
      if (Math.abs(preview.scrollTop - want) > 40) preview.scrollTop = want;
    };
    const add = (type: string, handler: EventListener) => {
      preview.addEventListener(type, handler, true);
      listeners.push({ type, handler });
    };
    add("load", () => correct());
    add("wheel", () => cleanup());
    add("touchstart", () => cleanup());
    add("pointerdown", () => cleanup());
    timers.push(window.setTimeout(correct, 400));
    timers.push(window.setTimeout(correct, 1200));
    timers.push(window.setTimeout(cleanup, 4000));
  }

  async returnToPosition(): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const preview = view?.containerEl.querySelector<HTMLElement>(".markdown-preview-view");
    if (!view?.file || !preview) {
      this.notify(this.t("notice.noPosition"));
      return;
    }
    const position = await this.store.position(view.file.path);
    if (!position) {
      this.notify(this.t("notice.noPosition"));
      return;
    }
    const max = preview.scrollHeight - preview.clientHeight;
    if (max > 0) preview.scrollTo({ top: position.ratio * max, behavior: "smooth" });
  }

  // ---------- Jumping ----------

  /**
   * Picks a markdown leaf for `path`. Clipped views (the sidebar has focus) make
   * `getActiveViewOfType` return null, so fall back to a leaf already showing the
   * note and then to the most recent leaf in the main area.
   */
  private leafForFile(path?: string): WorkspaceLeaf | null {
    if (path) {
      let found: WorkspaceLeaf | null = null;
      this.app.workspace.iterateAllLeaves((leaf) => {
        if (leaf.view instanceof MarkdownView && leaf.view.file?.path === path) found = leaf;
      });
      if (found) return found;
    }
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (active) return active.leaf;
    return this.app.workspace.getMostRecentLeaf() ?? this.app.workspace.getLeaf(false);
  }

  async jumpToHighlight(path: string, id: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;

    const leaf = this.leafForFile(path);
    if (!leaf) return;
    let activated = false;
    if (!(leaf.view instanceof MarkdownView) || leaf.view.file?.path !== path) {
      await leaf.openFile(file);
      activated = true;
    }
    // Clicking a sidebar item focuses the sidebar; explicitly activate the note
    // leaf so the mode check below sees the document that just opened.
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
    if (Platform.isMobile) {
      try {
        (this.app.workspace as unknown as { rightSplit?: { collapse?: () => void } }).rightSplit?.collapse?.();
      } catch {
        // Drawer API differs across versions; ignore.
      }
    }
    await sleep(activated ? 260 : 40);

    const view = leaf.view instanceof MarkdownView
      ? leaf.view
      : this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || view.file?.path !== path) return;

    const data = await this.store.load(path);
    const highlight = data?.highlights.find((item) => item.id === id);
    if (!highlight) return;

    if (view.getMode() === "preview") {
      const preview = view.containerEl.querySelector<HTMLElement>(".markdown-preview-view");
      if (!preview) return;
      let mark = findHighlightMark(preview, id);
      for (let attempt = 0; attempt < 5 && !mark; attempt++) {
        await sleep(180);
        mark = findHighlightMark(preview, id);
        if (!mark && attempt === 1) await this.renderPreview(preview, path);
      }
      if (mark) {
        mark.scrollIntoView({ block: "center", behavior: "smooth" });
        flash(mark);
      } else if (this.isOrphan(path, id)) {
        this.notify(this.t("sidebar.orphan"));
      }
    } else {
      const raw = view.editor.getValue();
      const source = buildSourceIndex(raw);
      const norm = buildNormIndex(source.text);
      const range = findRange(norm, highlight.anchor);
      if (range) {
        // `range` is in whitespace-collapsed space; map back to text offsets
        // before converting to raw editor offsets (mirrors live-render).
        const textRange = normRangeToRaw(norm, range);
        const from = textOffsetToRaw(source, textRange.from);
        const to = textOffsetToRaw(source, textRange.to);
        revealRangeInEditor(view, from, to);
      } else {
        this.notify(this.t("sidebar.orphan"));
      }
    }

    const sidebar = this.getSidebarView();
    if (sidebar) {
      sidebar.setFilePath(path);
      sidebar.scrollToItem(id);
    }
  }

  private async jumpRelative(direction: 1 | -1): Promise<void> {
    const path = this.activeFilePath();
    if (!path) return;
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) return;
    const preview = view.containerEl.querySelector<HTMLElement>(".markdown-preview-view");
    if (!preview) return;
    await this.renderPreview(preview, path);
    const marks = Array.from(preview.querySelectorAll<HTMLElement>("mark.rm-hl[data-rm-id]"));
    if (!marks.length) {
      this.notify(this.t("notice.noHighlights"));
      return;
    }
    const anchorTop = preview.getBoundingClientRect().top + 40;
    const sorted = marks.slice().sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const next = direction > 0
      ? sorted.find((mark) => mark.getBoundingClientRect().top > anchorTop)
      : sorted.slice().reverse().find((mark) => mark.getBoundingClientRect().top < anchorTop - 20);
    if (next) {
      next.scrollIntoView({ block: "center", behavior: "smooth" });
      flash(next);
    }
  }

  async openFile(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const leaf = this.leafForFile(path);
    if (leaf) await leaf.openFile(file);
  }

  // ---------- Export & clipboard ----------

  async exportCurrentNote(): Promise<void> {
    const path = this.activeFilePath();
    if (!path) return;
    const data = await this.store.load(path);
    await this.exportHighlights(path, data?.highlights.slice() || []);
  }

  async exportHighlights(path: string, highlights: Highlight[]): Promise<void> {
    if (!highlights.length) {
      this.notify(this.t("notice.exportEmpty"));
      return;
    }
    const name = baseName(path) || this.t("sidebar.untitled");
    const labels = {
      title: (value: string) => this.t("export.title", { name: value }),
      source: this.t("export.source"),
      count: (value: number) => this.t("export.count", { count: value }),
      note: this.t("export.note"),
      color: (value: string) => this.colorLabel(value as HighlightColor),
      body: this.t("sidebar.noHeading"),
      openInApp: this.t("export.openInApp"),
    };
    const content = buildExportMarkdown(highlights, name, path, this.settings, labels);
    const file = await writeExportFile(this.app, this.settings.exportFolder, `${name} 标注`, content);
    this.notify(this.t("notice.exported", { path: file.path }));
    if (this.settings.openExportAfterCreate) {
      const leaf = this.leafForFile(file.path);
      if (leaf) await leaf.openFile(file);
    }
  }

  async copyCurrentHighlights(): Promise<void> {
    const path = this.activeFilePath();
    if (!path) return;
    const data = await this.store.load(path);
    const highlights = data?.highlights || [];
    if (!highlights.length) {
      this.notify(this.t("notice.exportEmpty"));
      return;
    }
    const ok = await copyText(highlightsClipboard(highlights, path, true));
    this.notify(ok ? this.t("notice.copied") : this.t("notice.failed"));
  }

  async clearCurrentNote(): Promise<void> {
    const path = this.activeFilePath();
    if (!path) return;
    const data = await this.store.load(path);
    if (!data?.highlights.length) {
      this.notify(this.t("notice.exportEmpty"));
      return;
    }
    new ConfirmModal(
      this.app,
      this.t("sidebar.clear"),
      this.t("sidebar.clearConfirm"),
      this.t("sidebar.delete"),
      this.t("sidebar.cancel"),
      () => void this.store.clear(path).then(() => this.refreshSidebar(path))
    ).open();
  }
}
