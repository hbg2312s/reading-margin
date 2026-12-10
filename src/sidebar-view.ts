import { ItemView, MarkdownRenderer, Menu, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import { baseName } from "./paths";
import { ConfirmModal, copyText, formatDate, flash } from "./ui";
import { highlightsClipboard } from "./export";
import { buildNormIndex, findRange } from "./anchor";
import { normRangeToRaw } from "./paint";
import { buildSourceIndex, textOffsetToRaw, type SourceIndex } from "./source-index";
import { HIGHLIGHT_COLORS, type CompressedIndex, type Highlight, type HighlightColor, type PositionRecord, type VaultHighlightEntry } from "./types";
import { buildLibrary, type LibraryNote } from "./library";
import { findMatches, matchesSearch, parseSearch, type SearchQuery } from "./search";
import type ReadingMarginPlugin from "./main";

export const MARGIN_SIDEBAR_VIEW = "reading-margin-sidebar";

type Tab = "current" | "all" | "library";
type FilterKind = "all" | "notes" | "orphan" | HighlightColor;
type SortKind = "position" | "newest" | "oldest";

export class MarginSidebarView extends ItemView {
  private plugin: ReadingMarginPlugin;
  private filePath: string | null = null;
  private tab: Tab = "current";
  private query = "";
  private filter: FilterKind = "all";
  private sort: SortKind = "position";
  private collapsed = new Set<string>();
  private editingId: string | null = null;
  private refreshToken = 0;
  private listEl: HTMLElement | null = null;
  private countEl: HTMLElement | null = null;
  private filtersEl: HTMLElement | null = null;
  private tagFilter: string | null = null;
  private selectMode = false;
  private selected = new Map<string, string>();
  private batchBar: HTMLElement | null = null;
  private renderLimit = 80;
  private excerptCache = new Map<string, { raw: string; source: SourceIndex; norm: CompressedIndex }>();
  private searchCache: { raw: string; query: SearchQuery } | null = null;
  private excerptLoading = new Map<string, Promise<{ raw: string; source: SourceIndex; norm: CompressedIndex } | null>>();
  private libraryProgress: Record<string, PositionRecord> = {};
  private librarySort: "recent" | "count" | "progress" | "title" = "recent";
  private libraryOnlyNotes = false;

  constructor(leaf: WorkspaceLeaf, plugin: ReadingMarginPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return MARGIN_SIDEBAR_VIEW;
  }

  getDisplayText(): string {
    return this.plugin.t("sidebar.title");
  }

  getIcon(): string {
    return "highlighter";
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("rm-sidebar");
    this.applyAppearance();
    this.filePath = this.plugin.activeFilePath();
    await this.refresh();
  }

  private applyAppearance(): void {
    const el = this.contentEl;
    el.classList.toggle("rm-density-compact", this.plugin.settings.sidebarDensity === "compact");
    el.classList.remove("rm-font-small", "rm-font-normal", "rm-font-large");
    el.classList.add(`rm-font-${this.plugin.settings.sidebarFontSize}`);
  }

  async onClose(): Promise<void> {
    this.contentEl.empty();
  }

  setFilePath(path: string | null): void {
    if (this.filePath === path) return;
    this.filePath = path;
    this.editingId = null;
    this.selected.clear();
    this.tagFilter = null;
    this.renderLimit = 80;
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const token = ++this.refreshToken;
    this.applyAppearance();
    this.excerptCache.clear();
    let current: Highlight[] = [];
    let all: VaultHighlightEntry[] = [];

    if (this.filePath) {
      const data = await this.plugin.store.load(this.filePath);
      current = data ? data.highlights.slice() : [];
    }
    if (this.tab === "all" || this.tab === "library") all = await this.plugin.store.scanAll();
    if (this.tab === "library") {
      const sources = Array.from(new Set(all.map((entry) => entry.source)));
      const progress: Record<string, PositionRecord> = {};
      await Promise.all(
        sources.map(async (source) => {
          const record = await this.plugin.store.position(source);
          if (record) progress[source] = record;
        })
      );
      this.libraryProgress = progress;
    }
    if (token !== this.refreshToken) return;

    current.sort((a, b) => (a.anchor.offset || 0) - (b.anchor.offset || 0));
    const allHighlights = this.tab === "current" ? current : all.map((entry) => entry.highlight);
    const count =
      this.tab === "current"
        ? current.length
        : this.tab === "library"
          ? new Set(all.map((entry) => entry.source)).size
          : all.length;
    const notes = allHighlights.filter((highlight) => highlight.note.trim()).length;
    const header = this.buildHeader(count, notes);
    this.contentEl.empty();
    this.contentEl.appendChild(header);

    this.listEl = this.contentEl.createDiv({ cls: "rm-sidebar-list" });
    this.renderList(current, all);

    this.batchBar = document.createElement("div");
    this.batchBar.className = "rm-batch";
    this.contentEl.appendChild(this.batchBar);
    this.updateBatchBar();
  }

  private buildHeader(count: number, notes: number): HTMLElement {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const head = document.createElement("div");
    head.className = "rm-sidebar-head";

    const titleRow = document.createElement("div");
    titleRow.className = "rm-sidebar-title-row";
    const title = document.createElement("span");
    title.className = "rm-sidebar-title";
    if (this.tab === "all") {
      title.textContent = t("sidebar.tab.all");
      title.setAttribute("title", t("sidebar.tab.all"));
    } else if (this.tab === "library") {
      title.textContent = t("sidebar.tab.library");
      title.setAttribute("title", t("sidebar.tab.library"));
    } else {
      title.textContent = this.filePath ? baseName(this.filePath) || t("sidebar.untitled") : t("sidebar.title");
      title.setAttribute("title", this.filePath || t("sidebar.title"));
    }
    titleRow.appendChild(title);

    this.countEl = document.createElement("span");
    this.countEl.className = "rm-count";
    if (this.tab === "library") {
      this.countEl.textContent = t("sidebar.library.count", { count });
    } else {
      this.countEl.textContent = notes
        ? t("sidebar.countWithNotes", { count, notes })
        : t("sidebar.count", { count });
    }

    const spacer = document.createElement("span");
    spacer.className = "rm-spacer";
    titleRow.appendChild(spacer);
    titleRow.appendChild(this.countEl);

    const more = this.headerButton("more-horizontal", t("sidebar.more"));
    more.addEventListener("click", (event) => this.showHeaderMenu(event));
    titleRow.appendChild(more);
    head.appendChild(titleRow);

    const segmented = document.createElement("div");
    segmented.className = "rm-segmented";
    const currentTab = document.createElement("button");
    currentTab.type = "button";
    currentTab.className = "rm-segment";
    currentTab.textContent = t("sidebar.tab.current");
    currentTab.classList.toggle("is-active", this.tab === "current");
    currentTab.addEventListener("click", () => {
      this.tab = "current";
      this.editingId = null;
      this.selected.clear();
      this.tagFilter = null;
      this.renderLimit = 80;
      void this.refresh();
    });
    const allTab = document.createElement("button");
    allTab.type = "button";
    allTab.className = "rm-segment";
    allTab.textContent = t("sidebar.tab.all");
    allTab.classList.toggle("is-active", this.tab === "all");
    allTab.addEventListener("click", () => {
      this.tab = "all";
      this.editingId = null;
      this.selected.clear();
      this.tagFilter = null;
      this.renderLimit = 80;
      void this.refresh();
    });
    segmented.appendChild(currentTab);
    segmented.appendChild(allTab);
    const libraryTab = document.createElement("button");
    libraryTab.type = "button";
    libraryTab.className = "rm-segment";
    libraryTab.textContent = t("sidebar.tab.library");
    libraryTab.classList.toggle("is-active", this.tab === "library");
    libraryTab.addEventListener("click", () => {
      this.tab = "library";
      this.editingId = null;
      this.selected.clear();
      this.tagFilter = null;
      this.filter = "all";
      this.renderLimit = 80;
      void this.refresh();
    });
    segmented.appendChild(libraryTab);
    head.appendChild(segmented);

    const searchBox = document.createElement("label");
    searchBox.className = "rm-search-box";
    const searchIcon = document.createElement("span");
    searchIcon.className = "rm-search-icon";
    setIcon(searchIcon, "search");
    searchBox.appendChild(searchIcon);
    const search = document.createElement("input");
    search.type = "search";
    search.className = "rm-search";
    search.placeholder = t("sidebar.search");
    search.value = this.query;
    search.addEventListener("input", () => {
      this.query = search.value;
      this.renderLimit = 80;
      this.renderListOnly();
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        search.value = "";
        this.query = "";
        this.renderLimit = 80;
        this.renderListOnly();
      }
    });
    searchBox.appendChild(search);
    head.appendChild(searchBox);

    this.filtersEl = document.createElement("div");
    this.filtersEl.className = "rm-filters";
    head.appendChild(this.filtersEl);
    this.renderFilters();
    return head;
  }

  private headerButton(icon: string, label: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-icon-button";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    setIcon(button, icon);
    return button;
  }

  private showHeaderMenu(event: MouseEvent): void {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const menu = new Menu();

    menu.addItem((item) =>
      item
        .setTitle(this.selectMode ? t("sidebar.exitSelect") : t("sidebar.selectMode"))
        .setIcon("check-square")
        .setChecked(this.selectMode)
        .onClick(() => this.toggleSelectMode())
    );
    menu.addSeparator();

    if (this.tab === "current" && this.filePath) {
      menu.addItem((item) =>
        item
          .setTitle(t("sidebar.export"))
          .setIcon("arrow-down-to-line")
          .onClick(() => void this.plugin.exportCurrentNote())
      );
    }
    menu.addItem((item) =>
      item
        .setTitle(t("sidebar.refresh"))
        .setIcon("arrow-clockwise")
        .onClick(() => void this.plugin.refreshAllViews(true))
    );
    menu.addSeparator();

    const sorts: SortKind[] = ["position", "newest", "oldest"];
    for (const sort of sorts) {
      menu.addItem((item) =>
        item
          .setTitle(t(`sidebar.sort.${sort}`))
          .setChecked(this.sort === sort)
          .onClick(() => {
            this.sort = sort;
            this.renderLimit = 80;
            this.renderListOnly();
          })
      );
    }

    menu.addSeparator();
    menu.addItem((item) =>
      item
        .setTitle(this.plugin.marksVisible ? t("sidebar.hideMarks") : t("sidebar.showMarks"))
        .setIcon(this.plugin.marksVisible ? "eye-off" : "eye")
        .onClick(() => this.plugin.toggleMarksVisible())
    );
    menu.addItem((item) =>
      item
        .setTitle(this.plugin.focusMode ? t("sidebar.exitFocusMode") : t("sidebar.focusMode"))
        .setIcon("focus")
        .setChecked(this.plugin.focusMode)
        .onClick(() => this.plugin.toggleFocusMode())
    );
    menu.addSeparator();
    for (const density of ["comfortable", "compact"] as const) {
      menu.addItem((item) =>
        item
          .setTitle(density === "compact" ? t("settings.densityCompact") : t("settings.densityComfortable"))
          .setChecked(this.plugin.settings.sidebarDensity === density)
          .onClick(async () => {
            this.plugin.settings.sidebarDensity = density;
            await this.plugin.saveSettings();
            this.applyAppearance();
            this.renderListOnly();
          })
      );
    }

    if (this.tab === "current" && this.filePath) {
      menu.addSeparator();
      menu.addItem((item) =>
        item
          .setTitle(t("sidebar.clear"))
          .setIcon("trash-2")
          .onClick(() => {
            new ConfirmModal(
              this.app,
              t("sidebar.clear"),
              t("sidebar.clearConfirm"),
              t("sidebar.delete"),
              t("sidebar.cancel"),
              () => void this.plugin.clearCurrentNote()
            ).open();
          })
      );
    }

    menu.addSeparator();
    menu.addItem((item) =>
      item
        .setTitle(t("sidebar.settings"))
        .setIcon("settings")
        .onClick(() => this.plugin.openSettingsTab())
    );

    menu.showAtMouseEvent(event);
  }

  private dataForFilters(): {
    colors: Array<{ color: HighlightColor; count: number }>;
    notes: number;
    orphans: number;
  } {
    const counts = new Map<HighlightColor, number>();
    const highlights =
      this.tab === "all"
        ? this.plugin.store.getScanned().map((entry) => entry.highlight)
        : this.plugin.store.highlightsFor(this.filePath || "") || [];
    let notes = 0;
    let orphans = 0;
    for (const highlight of highlights) {
      counts.set(highlight.color, (counts.get(highlight.color) || 0) + 1);
      if (highlight.note.trim()) notes++;
      if (this.tab === "current" && this.plugin.isOrphan(this.filePath || "", highlight.id)) orphans++;
    }
    return {
      colors: HIGHLIGHT_COLORS.map((color) => ({ color, count: counts.get(color) || 0 })),
      notes,
      orphans,
    };
  }

  private renderFilters(): void {
    if (!this.filtersEl) return;
    this.filtersEl.empty();
    if (this.tab === "library") {
      this.renderLibraryControls();
      return;
    }
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const counts = this.dataForFilters();

    if (this.filter === "notes" && !counts.notes) this.filter = "all";
    if (this.filter === "orphan" && !counts.orphans) this.filter = "all";
    const selectedColor = counts.colors.find((entry) => entry.color === this.filter);
    if (selectedColor && !selectedColor.count) this.filter = "all";

    const addFilter = (label: string, value: FilterKind, className = ""): void => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `rm-filter${className}`;
      chip.textContent = label;
      chip.classList.toggle("is-active", this.filter === value);
      chip.addEventListener("click", () => {
        this.filter = this.filter === value && value !== "all" ? "all" : value;
        this.renderLimit = 80;
        this.renderFilters();
        this.renderListOnly();
      });
      this.filtersEl?.appendChild(chip);
    };

    const total = counts.colors.reduce((sum, entry) => sum + entry.count, 0);
    addFilter(`${t("sidebar.filter.all")} ${total}`, "all");
    if (counts.notes) addFilter(`${t("sidebar.filter.notes")} ${counts.notes}`, "notes");
    for (const { color, count } of counts.colors) {
      if (!count) continue;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "rm-filter rm-filter-color";
      chip.style.setProperty("--rm-c", this.plugin.settings.colors[color]);
      chip.classList.toggle("is-active", this.filter === color);
      const dot = document.createElement("span");
      dot.className = "rm-color-dot";
      dot.style.setProperty("--rm-c", this.plugin.settings.colors[color]);
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(String(count)));
      chip.setAttribute("title", this.plugin.translator.colorLabel(color));
      chip.addEventListener("click", () => {
        this.filter = this.filter === color ? "all" : color;
        this.renderLimit = 80;
        this.renderFilters();
        this.renderListOnly();
      });
      this.filtersEl.appendChild(chip);
    }
    if (counts.orphans) addFilter(`${t("sidebar.filter.orphan")} ${counts.orphans}`, "orphan", " rm-filter-warning");
    if (this.tagFilter) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "rm-filter rm-filter-tag is-active";
      chip.textContent = `#${this.tagFilter} ×`;
      chip.setAttribute("title", t("sidebar.tagFilter"));
      chip.addEventListener("click", () => {
        this.tagFilter = null;
        this.renderLimit = 80;
        this.renderFilters();
        this.renderListOnly();
      });
      this.filtersEl.appendChild(chip);
    }
  }

  private renderListOnly(): void {
    if (!this.listEl) return;
    const current = this.plugin.store.highlightsFor(this.filePath || "") || [];
    const all = this.tab === "all" || this.tab === "library" ? this.plugin.store.getScanned() : [];
    this.renderList(current, all);
    this.updateBatchBar();
  }

  private matches(highlight: Highlight, source?: string): boolean {
    if (this.filter === "notes" && !highlight.note.trim()) return false;
    if (this.filter === "orphan") {
      const path = source || this.filePath || "";
      if (!this.plugin.isOrphan(path, highlight.id)) return false;
    }
    if (
      this.filter !== "all" &&
      this.filter !== "notes" &&
      this.filter !== "orphan" &&
      highlight.color !== this.filter
    ) {
      return false;
    }
    const tags = (highlight.tags || []).map((tag) => tag.toLowerCase());
    if (this.tagFilter && !tags.includes(this.tagFilter.toLowerCase())) return false;
    return matchesSearch(this.currentSearch(), highlight, source);
  }

  private currentSearch(): SearchQuery {
    const raw = this.query.trim();
    if (this.searchCache && this.searchCache.raw === raw) return this.searchCache.query;
    const query = parseSearch(raw);
    this.searchCache = { raw, query };
    return query;
  }

  private renderQuote(element: HTMLElement, text: string): void {
    const query = this.currentSearch();
    const ranges = query.raw ? findMatches(text, query) : [];
    if (!ranges.length) {
      element.textContent = text;
      return;
    }
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const range of ranges) {
      if (range.start > cursor) fragment.appendChild(document.createTextNode(text.slice(cursor, range.start)));
      const hit = document.createElement("span");
      hit.className = "rm-hit";
      hit.textContent = text.slice(range.start, range.end);
      fragment.appendChild(hit);
      cursor = range.end;
    }
    if (cursor < text.length) fragment.appendChild(document.createTextNode(text.slice(cursor)));
    element.appendChild(fragment);
  }

  private sortHighlights(highlights: Highlight[]): Highlight[] {
    const copy = highlights.slice();
    copy.sort((a, b) => {
      const pinned = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinned !== 0) return pinned;
      if (this.sort === "newest") return b.createdAt - a.createdAt;
      if (this.sort === "oldest") return a.createdAt - b.createdAt;
      return (a.anchor.offset || 0) - (b.anchor.offset || 0);
    });
    return copy;
  }

  private sortEntries(entries: VaultHighlightEntry[]): VaultHighlightEntry[] {
    const copy = entries.slice();
    copy.sort((a, b) => {
      const pinned = (b.highlight.pinned ? 1 : 0) - (a.highlight.pinned ? 1 : 0);
      if (pinned !== 0) return pinned;
      if (this.sort === "newest") return b.highlight.createdAt - a.highlight.createdAt;
      if (this.sort === "oldest") return a.highlight.createdAt - b.highlight.createdAt;
      return (a.highlight.anchor.offset || 0) - (b.highlight.anchor.offset || 0);
    });
    return copy;
  }

  private renderList(current: Highlight[], all: VaultHighlightEntry[]): void {
    const list = this.listEl;
    if (!list) return;
    list.empty();
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);

    if (this.tab === "library") {
      this.renderLibrary(list, all);
      return;
    }

    if (this.tab === "current") {
      if (!this.filePath) {
        list.appendChild(this.emptyState(t("sidebar.noFile")));
        return;
      }
      const full = this.sortHighlights(current.filter((highlight) => this.matches(highlight)));
      if (!full.length) {
        list.appendChild(this.emptyState(current.length ? t("sidebar.empty.filter") : t("sidebar.empty.current")));
        return;
      }
      const visible = full.slice(0, this.renderLimit);
      if (this.sort !== "position") {
        for (const highlight of visible) {
          list.appendChild(this.renderItem(highlight, this.filePath, true, true));
        }
      } else {
        this.renderCurrentGroups(list, visible, full);
      }
      this.appendLoadMore(list, full.length - visible.length);
      return;
    }

    const full = all.filter((entry) => this.matches(entry.highlight, entry.source));
    if (!full.length) {
      list.appendChild(this.emptyState(all.length ? t("sidebar.empty.filter") : t("sidebar.empty.all")));
      return;
    }
    const visible = full.slice(0, this.renderLimit);
    const fullCounts = this.countBySource(full);
    for (const [source, entries] of this.groupBySource(visible)) {
      const key = `all|${source}`;
      const articleGroup = document.createElement("div");
      articleGroup.className = "rm-article";
      articleGroup.appendChild(this.groupHeader(baseName(source) || source, key, fullCounts.get(source) || entries.length, true));
      if (!this.collapsed.has(key)) {
        const groupItems = document.createElement("div");
        groupItems.className = "rm-article-items";
        for (const entry of this.sortEntries(entries)) {
          groupItems.appendChild(this.renderItem(entry.highlight, entry.source, false, false));
        }
        articleGroup.appendChild(groupItems);
      }
      list.appendChild(articleGroup);
    }
    this.appendLoadMore(list, full.length - visible.length);
  }

  private renderLibrary(list: HTMLElement, all: VaultHighlightEntry[]): void {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const notes = buildLibrary(all, this.libraryProgress, {
      query: this.query,
      sort: this.librarySort,
      onlyNotes: this.libraryOnlyNotes,
    });
    if (!notes.length) {
      list.appendChild(this.emptyState(all.length ? t("sidebar.empty.filter") : t("sidebar.library.empty")));
      return;
    }
    for (const note of notes) list.appendChild(this.renderLibraryRow(note));
  }

  private renderLibraryControls(): void {
    if (!this.filtersEl) return;
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const select = document.createElement("select");
    select.className = "rm-library-sort";
    const options: Array<["recent" | "count" | "progress" | "title", string]> = [
      ["recent", "sidebar.library.sort.recent"],
      ["count", "sidebar.library.sort.count"],
      ["progress", "sidebar.library.sort.progress"],
      ["title", "sidebar.library.sort.title"],
    ];
    for (const [value, key] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = t(key);
      option.selected = this.librarySort === value;
      select.appendChild(option);
    }
    select.addEventListener("change", () => {
      this.librarySort = select.value as "recent" | "count" | "progress" | "title";
      this.renderListOnly();
    });
    this.filtersEl.appendChild(select);

    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "rm-filter";
    chip.textContent = t("sidebar.library.onlyNotes");
    chip.classList.toggle("is-active", this.libraryOnlyNotes);
    chip.addEventListener("click", () => {
      this.libraryOnlyNotes = !this.libraryOnlyNotes;
      this.renderFilters();
      this.renderListOnly();
    });
    this.filtersEl.appendChild(chip);
  }

  private renderLibraryRow(note: LibraryNote): HTMLElement {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const row = document.createElement("div");
    row.className = "rm-library-note";
    row.dataset.path = note.path;

    const title = document.createElement("div");
    title.className = "rm-library-title";
    title.textContent = note.title;
    title.setAttribute("title", note.path);
    row.appendChild(title);

    const meta = document.createElement("div");
    meta.className = "rm-library-meta";
    meta.textContent = t("sidebar.library.meta", { count: note.highlightCount, notes: note.noteCount });
    row.appendChild(meta);

    const bar = document.createElement("div");
    bar.className = "rm-library-bar";
    const fill = document.createElement("span");
    fill.className = "rm-library-bar-fill";
    const percent = note.progress != null ? Math.round(note.progress * 100) : 0;
    fill.style.width = `${percent}%`;
    bar.appendChild(fill);
    row.appendChild(bar);

    const foot = document.createElement("div");
    foot.className = "rm-library-foot";
    const progressLabel = document.createElement("span");
    progressLabel.className = "rm-library-progress";
    progressLabel.textContent =
      note.progress != null ? t("sidebar.library.progress", { percent }) : t("sidebar.library.never");
    foot.appendChild(progressLabel);
    if (note.lastRead) {
      const readLabel = document.createElement("span");
      readLabel.className = "rm-library-read";
      readLabel.textContent = t("sidebar.library.lastRead", { date: formatDate(note.lastRead, this.plugin.settings.language) });
      foot.appendChild(readLabel);
    }
    row.appendChild(foot);

    row.addEventListener("click", () => {
      void this.plugin.openFile(note.path);
    });
    return row;
  }

  private groupBySource(entries: VaultHighlightEntry[]): Map<string, VaultHighlightEntry[]> {
    const groups = new Map<string, VaultHighlightEntry[]>();
    for (const entry of entries) {
      const list = groups.get(entry.source);
      if (list) list.push(entry);
      else groups.set(entry.source, [entry]);
    }
    return groups;
  }

  private countBySource(entries: VaultHighlightEntry[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const entry of entries) counts.set(entry.source, (counts.get(entry.source) || 0) + 1);
    return counts;
  }

  private appendLoadMore(list: HTMLElement, remaining: number): void {
    if (remaining <= 0) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-load-more";
    button.textContent = this.plugin.t("sidebar.loadMore", { count: remaining });
    button.addEventListener("click", () => {
      this.renderLimit += 80;
      this.renderListOnly();
    });
    list.appendChild(button);
  }

  private renderCurrentGroups(list: HTMLElement, highlights: Highlight[], fullForCounts: Highlight[] = highlights): void {
    const counts = new Map<string, number>();
    for (const highlight of fullForCounts) {
      const heading = (highlight.anchor.heading || []).slice(-1)[0] || this.plugin.t("sidebar.noHeading");
      counts.set(heading, (counts.get(heading) || 0) + 1);
    }
    const groups = new Map<string, Highlight[]>();
    for (const highlight of highlights) {
      const heading = (highlight.anchor.heading || []).slice(-1)[0] || this.plugin.t("sidebar.noHeading");
      const listForHeading = groups.get(heading);
      if (listForHeading) listForHeading.push(highlight);
      else groups.set(heading, [highlight]);
    }
    for (const [heading, entries] of groups) {
      const key = `${this.filePath}|${heading}`;
      list.appendChild(this.groupHeader(heading, key, counts.get(heading) ?? entries.length));
      if (this.collapsed.has(key)) continue;
      for (const highlight of entries) {
        list.appendChild(this.renderItem(highlight, this.filePath || "", true, false));
      }
    }
  }

  private groupHeader(label: string, key: string, count: number, article = false): HTMLElement {
    const group = document.createElement("div");
    group.className = article ? "rm-group rm-group-article" : "rm-group";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "rm-group-toggle";

    const chevron = document.createElement("span");
    chevron.className = "rm-group-chevron";
    setIcon(chevron, this.collapsed.has(key) ? "chevron-right" : "chevron-down");
    toggle.appendChild(chevron);

    if (article) {
      const icon = document.createElement("span");
      icon.className = "rm-group-icon";
      setIcon(icon, "file-text");
      toggle.appendChild(icon);
    }

    const text = document.createElement("span");
    text.className = "rm-group-text";
    text.textContent = label;
    if (article) text.setAttribute("title", label);
    toggle.appendChild(text);

    const amount = document.createElement("span");
    amount.className = "rm-group-count";
    amount.textContent = String(count);
    toggle.appendChild(amount);

    toggle.addEventListener("click", () => {
      if (this.collapsed.has(key)) this.collapsed.delete(key);
      else this.collapsed.add(key);
      this.renderListOnly();
    });
    group.appendChild(toggle);
    return group;
  }

  private renderItem(highlight: Highlight, source: string, current: boolean, showHeading = false): HTMLElement {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const item = document.createElement("div");
    item.className = "rm-item";
    item.dataset.id = highlight.id;
    item.dataset.source = source;
    item.style.setProperty("--rm-c", this.plugin.settings.colors[highlight.color]);

    if (this.selectMode) {
      const check = document.createElement("span");
      check.className = "rm-item-check";
      check.setAttribute("aria-hidden", "true");
      if (this.selected.has(highlight.id)) {
        check.classList.add("is-on");
        item.classList.add("is-selected");
      }
      item.appendChild(check);
    }

    const color = document.createElement("span");
    color.className = "rm-item-color";
    color.setAttribute("aria-hidden", "true");
    item.appendChild(color);

    if (this.editingId === highlight.id) {
      item.appendChild(this.renderEditor(highlight, source));
      return item;
    }

    const body = document.createElement("div");
    body.className = "rm-item-body";
    body.addEventListener("click", (event) => {
      if (this.selectMode) {
        this.toggleSelected(highlight.id, source);
        return;
      }
      // Let links inside a rendered note behave normally.
      if ((event.target as HTMLElement | null)?.closest("a")) return;
      void this.plugin.jumpToHighlight(source, highlight.id);
    });

    const quote = document.createElement("div");
    quote.className = "rm-item-quote";
    this.renderQuote(quote, highlight.anchor.quote);
    body.appendChild(quote);
    if (!this.query.trim()) void this.fillQuoteExcerpt(quote, source, highlight, item);

    if (highlight.note.trim()) {
      const note = document.createElement("div");
      note.className = "rm-item-note";
      note.addEventListener("click", (event) => {
        if ((event.target as HTMLElement | null)?.closest("a")) event.stopPropagation();
      });
      body.appendChild(note);
      void MarkdownRenderer.render(this.app, highlight.note, note, source, this).catch(() => {
        note.textContent = highlight.note;
      });
    }

    if ((highlight.tags || []).length) {
      const tagsRow = document.createElement("div");
      tagsRow.className = "rm-item-tags";
      for (const tag of highlight.tags || []) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "rm-tag";
        chip.textContent = `#${tag}`;
        chip.addEventListener("click", (event) => {
          event.stopPropagation();
          this.setTagFilter(tag);
        });
        tagsRow.appendChild(chip);
      }
      body.appendChild(tagsRow);
    }

    const meta = document.createElement("div");
    meta.className = "rm-item-meta";
    if (highlight.pinned) {
      item.classList.add("is-pinned");
      const pin = document.createElement("span");
      pin.className = "rm-item-pin";
      setIcon(pin, "pin");
      pin.setAttribute("aria-label", t("sidebar.pinned"));
      meta.appendChild(pin);
    }
    if (!current) {
      // The note title in the "All notes" tab doubles as a jump-to-source entry.
      const file = document.createElement("button");
      file.type = "button";
      file.className = "rm-item-file rm-item-file-link";
      file.textContent = baseName(source) || source;
      file.setAttribute("title", t("sidebar.jump"));
      file.setAttribute("aria-label", `${t("sidebar.jump")} · ${baseName(source) || source}`);
      file.addEventListener("click", (event) => {
        event.stopPropagation();
        void this.plugin.jumpToHighlight(source, highlight.id);
      });
      meta.appendChild(file);
    }
    if (this.plugin.isOrphan(source, highlight.id)) {
      const orphan = document.createElement("span");
      orphan.className = "rm-badge rm-badge-action";
      orphan.textContent = t("sidebar.orphan");
      orphan.setAttribute("title", t("sidebar.reanchor"));
      orphan.addEventListener("click", (event) => {
        event.stopPropagation();
        this.plugin.beginReanchor(source, highlight.id);
      });
      meta.appendChild(orphan);
      item.classList.add("is-orphan");
    }
    const heading = (highlight.anchor.heading || []).slice(-1)[0];
    if ((!current || showHeading) && heading) {
      const label = document.createElement("span");
      label.className = "rm-item-heading";
      label.textContent = heading;
      meta.appendChild(label);
    }
    const date = document.createElement("span");
    date.textContent = formatDate(highlight.createdAt, this.plugin.translator.lang);
    meta.appendChild(date);
    body.appendChild(meta);
    item.appendChild(body);

    const more = this.actionButton("more-horizontal", t("sidebar.actions"));
    more.classList.add("rm-item-more");
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      this.showItemMenu(event, highlight, source);
    });
    item.appendChild(more);

    item.addEventListener("mouseenter", () => {
      if (current) this.plugin.hoverHighlight(source, highlight.id, true);
    });
    item.addEventListener("mouseleave", () => {
      if (current) this.plugin.hoverHighlight(source, highlight.id, false);
    });

    // Right-click (desktop) opens the action menu directly; long-press on touch
    // does the same, so changing colour or editing a note needs no "⋯".
    item.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.showItemMenu(event, highlight, source);
    });
    let pressTimer: number | null = null;
    const clearPress = () => {
      if (pressTimer != null) {
        window.clearTimeout(pressTimer);
        pressTimer = null;
      }
    };
    item.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) return;
      clearPress();
      pressTimer = window.setTimeout(() => {
        pressTimer = null;
        const rect = item.getBoundingClientRect();
        this.showItemMenuAt({ x: rect.left + 16, y: rect.top + 16 }, highlight, source);
      }, 500);
    }, { passive: true });
    item.addEventListener("touchmove", clearPress, { passive: true });
    item.addEventListener("touchend", clearPress);
    item.addEventListener("touchcancel", clearPress);

    // The quote is clamped to a few lines; offer a toggle once it overflows.
    window.setTimeout(() => this.setupQuoteExpansion(item, quote), 0);
    return item;
  }

  private async getSource(path: string): Promise<{ raw: string; source: SourceIndex; norm: CompressedIndex } | null> {
    const cached = this.excerptCache.get(path);
    if (cached) return cached;
    const pending = this.excerptLoading.get(path);
    if (pending) return pending;
    const promise = (async () => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) return null;
      try {
        const raw = await this.app.vault.cachedRead(file);
        const source = buildSourceIndex(raw);
        const norm = buildNormIndex(source.text);
        const entry = { raw, source, norm };
        this.excerptCache.set(path, entry);
        return entry;
      } catch {
        return null;
      }
    })();
    this.excerptLoading.set(path, promise);
    try {
      return await promise;
    } finally {
      this.excerptLoading.delete(path);
    }
  }

  /** Re-slices the original Markdown for a highlight so its formatting and
   *  line breaks survive in the sidebar (the anchor only holds plain text). */
  private async excerptMarkdown(path: string, anchor: Highlight["anchor"]): Promise<string> {
    const entry = await this.getSource(path);
    if (!entry) return anchor.quote;
    const range = findRange(entry.norm, anchor);
    if (!range) return anchor.quote;
    const textRange = normRangeToRaw(entry.norm, range);
    const from = textOffsetToRaw(entry.source, textRange.from);
    const to = textOffsetToRaw(entry.source, textRange.to);
    const slice = entry.raw.slice(from, to).trim();
    return slice || anchor.quote;
  }

  private async fillQuoteExcerpt(quote: HTMLElement, source: string, highlight: Highlight, item: HTMLElement): Promise<void> {
    const markdown = await this.excerptMarkdown(source, highlight.anchor);
    if (!quote.isConnected) return;
    // Nothing richer than the already shown plain quote.
    if (!markdown || markdown === highlight.anchor.quote) return;
    quote.empty();
    try {
      await MarkdownRenderer.render(this.app, markdown, quote, source, this);
      this.stripStrayMarkers(quote);
      quote.classList.add("rm-quote-md");
    } catch {
      quote.textContent = markdown;
    }
    if (!quote.isConnected) return;
    this.setupQuoteExpansion(item, quote);
  }

  /** Unbalanced emphasis markers (a selection cut inside **bold**) render as
   *  literal text; drop them so the excerpt stays clean. */
  private stripStrayMarkers(el: HTMLElement): void {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let node: Node | null = walker.nextNode();
    while (node) {
      if (/\*\*|__|~~/.test(node.nodeValue || "")) nodes.push(node as Text);
      node = walker.nextNode();
    }
    for (const text of nodes) {
      text.nodeValue = (text.nodeValue || "").replace(/\*\*|__|~~/g, "");
    }
  }

  private setupQuoteExpansion(item: HTMLElement, quote: HTMLElement): void {
    if (!quote.isConnected) return;
    if (this.selectMode) return;
    if (item.querySelector(".rm-item-expand")) return;
    if (quote.scrollHeight <= quote.clientHeight + 1) return;
    const t = (key: string) => this.plugin.t(key);
    item.classList.add("has-overflow");

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "rm-item-expand";
    toggle.textContent = t("sidebar.expand");

    const setExpanded = (expanded: boolean) => {
      quote.classList.toggle("is-expanded", expanded);
      item.classList.toggle("is-expanded", expanded);
      toggle.textContent = expanded ? t("sidebar.collapse") : t("sidebar.expand");
    };
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      setExpanded(!quote.classList.contains("is-expanded"));
    });
    quote.after(toggle);
  }


  private buildItemMenu(highlight: Highlight, source: string): Menu {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const menu = new Menu();

    menu.addItem((item) =>
      item
        .setTitle(t("sidebar.jump"))
        .setIcon("crosshair")
        .onClick(() => void this.plugin.jumpToHighlight(source, highlight.id))
    );
    if (this.plugin.isOrphan(source, highlight.id)) {
      menu.addItem((item) =>
        item
          .setTitle(t("sidebar.reanchor"))
          .setIcon("locate")
          .onClick(() => this.plugin.beginReanchor(source, highlight.id))
      );
    }
    menu.addItem((item) =>
      item
        .setTitle(highlight.pinned ? t("sidebar.unpin") : t("sidebar.pin"))
        .setIcon("pin")
        .onClick(() => void this.plugin.updateHighlight(source, highlight.id, { pinned: !highlight.pinned }))
    );
    menu.addItem((item) =>
      item
        .setTitle(highlight.note.trim() ? t("sidebar.edit") : t("sidebar.addNote"))
        .setIcon("pencil")
        .onClick(() => {
          this.editingId = highlight.id;
          this.renderListOnly();
          const target = this.listEl?.querySelector<HTMLTextAreaElement>(
            `[data-id="${CSS.escape(highlight.id)}"] textarea`
          );
          target?.focus();
        })
    );
    menu.addItem((item) =>
      item
        .setTitle(t("sidebar.copy"))
        .setIcon("copy")
        .onClick(() => {
          const text = highlight.note.trim()
            ? `> ${highlight.anchor.quote}\n\n${highlight.note.trim()}`
            : `> ${highlight.anchor.quote}`;
          void copyText(text).then((ok) => {
            if (ok) this.plugin.notify(t("notice.copied"));
          });
        })
    );

    menu.addSeparator();
    for (const color of HIGHLIGHT_COLORS) {
      menu.addItem((item) =>
        item
          .setTitle(this.plugin.translator.colorLabel(color))
          .setChecked(highlight.color === color)
          .onClick(() => void this.plugin.updateHighlight(source, highlight.id, { color }))
      );
    }

    menu.addSeparator();
    menu.addItem((item) =>
      item
        .setTitle(t("sidebar.delete"))
        .setIcon("trash-2")
        .onClick(() => {
          new ConfirmModal(
            this.app,
            t("sidebar.delete"),
            t("sidebar.deleteBody"),
            t("sidebar.delete"),
            t("sidebar.cancel"),
            () => void this.plugin.deleteHighlight(source, highlight.id)
          ).open();
        })
    );

    return menu;
  }

  private showItemMenu(event: MouseEvent, highlight: Highlight, source: string): void {
    this.buildItemMenu(highlight, source).showAtMouseEvent(event);
  }

  private showItemMenuAt(pos: { x: number; y: number }, highlight: Highlight, source: string): void {
    this.buildItemMenu(highlight, source).showAtPosition(pos);
  }

  private renderEditor(highlight: Highlight, source: string): HTMLElement {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const editor = document.createElement("div");
    editor.className = "rm-item-editor";
    const textarea = document.createElement("textarea");
    textarea.value = highlight.note || "";
    textarea.placeholder = t("sidebar.notePlaceholder");
    textarea.rows = 4;
    editor.appendChild(textarea);

    const row = document.createElement("div");
    row.className = "rm-item-editor-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "rm-text-button";
    cancel.textContent = t("sidebar.cancel");
    const save = document.createElement("button");
    save.type = "button";
    save.className = "rm-text-button rm-primary";
    save.textContent = t("sidebar.save");
    row.appendChild(cancel);
    row.appendChild(save);
    editor.appendChild(row);

    const commit = async () => {
      const note = textarea.value;
      this.editingId = null;
      await this.plugin.updateHighlight(source, highlight.id, { note });
      await this.refresh();
    };
    save.addEventListener("click", (event) => {
      event.stopPropagation();
      void commit();
    });
    cancel.addEventListener("click", (event) => {
      event.stopPropagation();
      this.editingId = null;
      this.renderListOnly();
    });
    textarea.addEventListener("click", (event) => event.stopPropagation());
    textarea.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.editingId = null;
        this.renderListOnly();
      }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void commit();
      }
    });
    return editor;
  }

  private actionButton(icon: string, label: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-icon-button";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    setIcon(button, icon);
    return button;
  }

  private emptyState(text: string): HTMLElement {
    const empty = document.createElement("div");
    empty.className = "rm-empty";
    const icon = document.createElement("div");
    icon.className = "rm-empty-icon";
    setIcon(icon, "highlighter");
    empty.appendChild(icon);
    const message = document.createElement("p");
    message.textContent = text;
    empty.appendChild(message);
    return empty;
  }

  private toggleSelectMode(): void {
    this.selectMode = !this.selectMode;
    if (!this.selectMode) this.selected.clear();
    void this.refresh();
  }

  private toggleSelected(id: string, source: string): void {
    if (this.selected.has(id)) this.selected.delete(id);
    else this.selected.set(id, source);
    const item = this.listEl?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    if (item) {
      const on = this.selected.has(id);
      item.classList.toggle("is-selected", on);
      item.querySelector(".rm-item-check")?.classList.toggle("is-on", on);
    }
    this.updateBatchBar();
  }

  private setTagFilter(tag: string): void {
    this.tagFilter = this.tagFilter === tag ? null : tag;
    this.renderFilters();
    this.renderListOnly();
  }

  private batchButton(label: string, onClick: () => void, variant = ""): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `rm-batch-btn${variant ? ` ${variant}` : ""}`;
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick();
    });
    return button;
  }

  private updateBatchBar(): void {
    const bar = this.batchBar;
    if (!bar) return;
    bar.empty();
    if (!this.selectMode) {
      bar.classList.add("is-hidden");
      return;
    }
    bar.classList.remove("is-hidden");
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const info = document.createElement("span");
    info.className = "rm-batch-count";
    info.textContent = t("sidebar.batch.count", { count: this.selected.size });
    bar.appendChild(info);
    const spacer = document.createElement("span");
    spacer.className = "rm-spacer";
    bar.appendChild(spacer);

    bar.appendChild(this.batchButton(t("sidebar.batch.all"), () => this.batchSelectAll()));
    bar.appendChild(this.batchButton(t("sidebar.batch.color"), () => this.batchColorMenu(bar)));
    bar.appendChild(this.batchButton(t("sidebar.batch.copy"), () => void this.batchCopy()));
    if (this.tab === "current" && this.filePath) {
      bar.appendChild(this.batchButton(t("sidebar.batch.export"), () => void this.batchExport()));
    }
    bar.appendChild(this.batchButton(t("sidebar.batch.delete"), () => this.batchDeleteConfirm(), "rm-batch-danger"));
    bar.appendChild(this.batchButton(t("sidebar.batch.clear"), () => {
      this.selected.clear();
      this.renderListOnly();
    }));
  }

  private batchSelectAll(): void {
    // Select every highlight matching the current filters, not just this page.
    const entries: Array<{ id: string; source: string }> = [];
    if (this.tab === "current") {
      if (this.filePath) {
        for (const highlight of this.plugin.store.highlightsFor(this.filePath) || []) {
          if (this.matches(highlight)) entries.push({ id: highlight.id, source: this.filePath });
        }
      }
    } else {
      for (const entry of this.plugin.store.getScanned()) {
        if (this.matches(entry.highlight, entry.source)) entries.push({ id: entry.highlight.id, source: entry.source });
      }
    }
    const allSelected = entries.length > 0 && entries.every((entry) => this.selected.has(entry.id));
    this.selected.clear();
    if (!allSelected) for (const entry of entries) this.selected.set(entry.id, entry.source);
    this.renderListOnly();
  }

  private groupedSelection(): Map<string, Set<string>> {
    const groups = new Map<string, Set<string>>();
    for (const [id, source] of this.selected) {
      const set = groups.get(source);
      if (set) set.add(id);
      else groups.set(source, new Set([id]));
    }
    return groups;
  }

  private async batchCopy(): Promise<void> {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    if (!this.selected.size) { this.plugin.notify(t("sidebar.noSelectionHint")); return; }
    const groups = this.groupedSelection();
    const parts: string[] = [];
    for (const [source, ids] of groups) {
      const data = await this.plugin.store.load(source);
      const list = (data?.highlights || []).filter((highlight) => ids.has(highlight.id));
      if (!list.length) continue;
      if (groups.size > 1) parts.push(`## ${baseName(source)}`);
      parts.push(highlightsClipboard(list, source, true));
    }
    const ok = await copyText(parts.join("\n\n"));
    this.plugin.notify(ok ? t("notice.copied") : t("notice.failed"));
  }

  private async batchExport(): Promise<void> {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    const path = this.filePath;
    if (!path || !this.selected.size) { this.plugin.notify(t("sidebar.noSelectionHint")); return; }
    const data = await this.plugin.store.load(path);
    const list = (data?.highlights || []).filter((highlight) => this.selected.has(highlight.id));
    await this.plugin.exportHighlights(path, list);
  }

  private batchDeleteConfirm(): void {
    const t = (key: string, vars?: Record<string, string | number>) => this.plugin.t(key, vars);
    if (!this.selected.size) { this.plugin.notify(t("sidebar.noSelectionHint")); return; }
    new ConfirmModal(
      this.app,
      t("sidebar.batch.delete"),
      t("sidebar.batch.deleteConfirm", { count: this.selected.size }),
      t("sidebar.batch.delete"),
      t("sidebar.cancel"),
      () => void this.batchDelete()
    ).open();
  }

  private async batchDelete(): Promise<void> {
    const entries: Array<{ path: string; id: string }> = [];
    for (const [id, source] of this.selected) entries.push({ path: source, id });
    this.selected.clear();
    await this.plugin.deleteHighlights(entries);
  }

  private batchColorMenu(anchor: HTMLElement): void {
    const menu = new Menu();
    for (const color of HIGHLIGHT_COLORS) {
      menu.addItem((item) =>
        item
          .setTitle(this.plugin.translator.colorLabel(color))
          .setIcon("circle")
          .onClick(() => void this.batchColor(color))
      );
    }
    const rect = anchor.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.top });
  }

  private async batchColor(color: HighlightColor): Promise<void> {
    const groups = this.groupedSelection();
    this.plugin.store.beginHistoryGroup();
    try {
      for (const [source, ids] of groups) {
        const data = await this.plugin.store.load(source);
        if (!data) continue;
        const next = data.highlights.map((highlight) =>
          ids.has(highlight.id) ? { ...highlight, color, updatedAt: Date.now() } : highlight
        );
        await this.plugin.store.replaceAll(source, next);
      }
    } finally {
      this.plugin.store.endHistoryGroup();
    }
    this.selected.clear();
    await this.refresh();
  }

  scrollToItem(id: string): void {
    const item = this.listEl?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    item?.scrollIntoView({ block: "nearest" });
    flash(item);
  }
}