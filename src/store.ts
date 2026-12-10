import type { App, TFile } from "obsidian";
import { normalizeFolder, normalizeNotePath, progressFolder, progressPath, progressPathFor, sidecarPath, trashPath } from "./paths";
import { normalizeTags } from "./tags";
import type { Highlight, NoteHighlightFile, PositionFile, PositionRecord, ProgressFile, VaultHighlightEntry } from "./types";

function emptyFile(path: string): NoteHighlightFile {
  return { version: 1, source: normalizeNotePath(path), updatedAt: Date.now(), highlights: [] };
}

function sortHighlights(highlights: Highlight[]): Highlight[] {
  return highlights.slice().sort((a, b) => {
    const left = a.anchor?.offset ?? 0;
    const right = b.anchor?.offset ?? 0;
    if (left !== right) return left - right;
    return a.createdAt - b.createdAt;
  });
}

export class MarginStore {
  private cache = new Map<string, NoteHighlightFile | null>();
  private loads = new Map<string, Promise<NoteHighlightFile | null>>();
  private progressCache = new Map<string, PositionRecord>();
  private progressKnown = new Set<string>();
  private progressLoads = new Map<string, Promise<PositionRecord | null>>();
  private progressDirty = new Set<string>();
  private progressTimer: number | null = null;
  private progressMigrated: Promise<void> | null = null;
  private allCache: { at: number; entries: VaultHighlightEntry[] } | null = null;
  private recentWrites = new Map<string, number>();
  private history: Array<{ changes: Array<{ path: string; before: Highlight[] }> }> = [];
  private historyLimit = 60;
  private historyTx = 0;
  private historyTxCaptures = new Map<string, Highlight[]>();
  private onChange: (path?: string) => void;

  constructor(
    private app: App,
    private folder: () => string,
    private keepDeleted: () => boolean,
    onChange: (path?: string) => void
  ) {
    this.onChange = onChange;
  }

  private adapter() {
    return this.app.vault.adapter;
  }

  private async ensureFolder(path: string): Promise<void> {
    const adapter = this.adapter();
    if (!(await adapter.exists(path))) {
      try {
        await adapter.mkdir(path);
      } catch {
        // A concurrent create may have won; ignore.
      }
    }
  }

  getCached(path: string): NoteHighlightFile | null {
    return this.cache.get(normalizeNotePath(path)) ?? null;
  }

  isKnown(path: string): boolean {
    return this.cache.has(normalizeNotePath(path));
  }

  highlightsFor(path: string): Highlight[] | null {
    const file = this.getCached(path);
    return file ? sortHighlights(file.highlights) : null;
  }

  async load(path: string, force = false): Promise<NoteHighlightFile | null> {
    const key = normalizeNotePath(path);
    if (!force && this.cache.has(key)) return this.cache.get(key) ?? null;
    const pending = this.loads.get(key);
    if (pending) return pending;

    const promise = (async () => {
      const target = sidecarPath(this.folder(), key);
      try {
        if (!(await this.adapter().exists(target))) {
          this.cache.set(key, null);
          return null;
        }
        const content = await this.adapter().read(target);
        const parsed = JSON.parse(content) as NoteHighlightFile;
        if (!parsed || !Array.isArray(parsed.highlights)) throw new Error("invalid sidecar");
        const normalized: NoteHighlightFile = {
          version: 1,
          source: normalizeNotePath(parsed.source || key),
          updatedAt: Number(parsed.updatedAt) || Date.now(),
          highlights: parsed.highlights
            .filter((highlight) => highlight && highlight.id && highlight.anchor)
            .map((highlight) => ({
              ...highlight,
              color: highlight.color || "red",
              note: highlight.note || "",
              tags: normalizeTags(highlight.tags),
              pinned: Boolean(highlight.pinned),
            })),
        };
        this.cache.set(key, normalized);
        return normalized;
      } catch (error) {
        console.warn(`[Reading Margin] Could not read annotations for ${key}`, error);
        this.cache.set(key, null);
        return null;
      } finally {
        this.loads.delete(key);
      }
    })();

    this.loads.set(key, promise);
    return promise;
  }

  private async save(path: string, data: NoteHighlightFile, backup = true): Promise<void> {
    const key = normalizeNotePath(path);
    const target = sidecarPath(this.folder(), key);
    await this.ensureFolder(this.folder());
    await this.ensureFolder(target.slice(0, target.lastIndexOf("/")));
    data.version = 1;
    data.source = key;
    data.updatedAt = Date.now();
    data.highlights = sortHighlights(data.highlights);
    this.cache.set(key, data);
    this.allCache = null;
    this.markWrite(key);

    const adapter = this.adapter();
    if (backup) {
      try {
        if (await adapter.exists(target)) {
          const previous = await adapter.read(target);
          if (previous) await adapter.write(`${target}.bak`, previous);
        }
      } catch {
        // Backups are best effort; never block saving.
      }
    }
    await adapter.write(target, JSON.stringify(data, null, 2));
    this.onChange(key);
  }

  private recordHistory(path: string, before: Highlight[]): void {
    const key = normalizeNotePath(path);
    if (this.historyTx > 0) {
      if (!this.historyTxCaptures.has(key)) this.historyTxCaptures.set(key, before);
      return;
    }
    this.pushHistory([{ path: key, before }]);
  }

  /** Coalesces every mutation until endHistoryGroup into a single undo step. */
  beginHistoryGroup(): void {
    if (this.historyTx === 0) this.historyTxCaptures.clear();
    this.historyTx++;
  }

  endHistoryGroup(): void {
    if (this.historyTx === 0) return;
    this.historyTx--;
    if (this.historyTx > 0) return;
    if (this.historyTxCaptures.size) {
      this.pushHistory(Array.from(this.historyTxCaptures, ([path, before]) => ({ path, before })));
    }
    this.historyTxCaptures.clear();
  }

  private pushHistory(changes: Array<{ path: string; before: Highlight[] }>): void {
    this.history.push({ changes });
    if (this.history.length > this.historyLimit) this.history.shift();
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }

  /** Restores the most recent change (one or more notes). Returns the touched paths. */
  async undo(): Promise<string[]> {
    const entry = this.history.pop();
    if (!entry) return [];
    for (const change of entry.changes) await this.restoreRaw(change.path, change.before);
    for (const change of entry.changes) this.onChange(change.path);
    return entry.changes.map((change) => change.path);
  }

  private async restoreRaw(path: string, highlights: Highlight[]): Promise<void> {
    const key = normalizeNotePath(path);
    const target = sidecarPath(this.folder(), key);
    const adapter = this.adapter();
    this.allCache = null;
    this.markWrite(key);
    if (!highlights.length) {
      try {
        if (await adapter.exists(target)) await adapter.remove(target);
      } catch (error) {
        console.warn("[Reading Margin] Could not undo removal", error);
      }
      this.cache.set(key, null);
      return;
    }
    const file: NoteHighlightFile = { version: 1, source: key, updatedAt: Date.now(), highlights: sortHighlights(highlights) };
    this.cache.set(key, file);
    await this.ensureFolder(this.folder());
    await this.ensureFolder(target.slice(0, target.lastIndexOf("/")));
    await adapter.write(target, JSON.stringify(file, null, 2));
  }

  async add(path: string, highlight: Highlight): Promise<void> {
    const file = (await this.load(path)) || emptyFile(path);
    const before = file.highlights.slice();
    file.highlights.push(highlight);
    this.recordHistory(path, before);
    await this.save(path, file);
  }

  /** Replaces the whole highlight list for a note (used by overlap merging). */
  async replaceAll(path: string, highlights: Highlight[]): Promise<void> {
    const key = normalizeNotePath(path);
    const file = (await this.load(path)) || emptyFile(path);
    const before = file.highlights.slice();
    if (!highlights.length) {
      if (before.length) this.recordHistory(path, before);
      await this.removeSidecar(path);
      this.onChange(key);
      return;
    }
    file.highlights = highlights;
    this.recordHistory(path, before);
    await this.save(path, file);
  }

  async update(path: string, id: string, patch: Partial<Highlight>): Promise<Highlight | null> {
    const file = await this.load(path);
    if (!file) return null;
    const index = file.highlights.findIndex((highlight) => highlight.id === id);
    if (index < 0) return null;
    const before = file.highlights.slice();
    const updated = { ...file.highlights[index], ...patch, updatedAt: Date.now() };
    file.highlights[index] = updated;
    this.recordHistory(path, before);
    await this.save(path, file);
    return updated;
  }

  async remove(path: string, id: string): Promise<void> {
    const file = await this.load(path);
    if (!file) return;
    const next = file.highlights.filter((highlight) => highlight.id !== id);
    if (next.length === file.highlights.length) return;
    const before = file.highlights.slice();
    if (!next.length) {
      this.recordHistory(path, before);
      await this.removeSidecar(path);
      this.onChange(normalizeNotePath(path));
      return;
    }
    file.highlights = next;
    this.recordHistory(path, before);
    await this.save(path, file);
  }

  async clear(path: string): Promise<void> {
    const file = await this.load(path);
    const before = file ? file.highlights.slice() : [];
    if (before.length) this.recordHistory(path, before);
    await this.removeSidecar(path);
    this.onChange(normalizeNotePath(path));
  }

  private async removeSidecar(path: string): Promise<void> {
    const key = normalizeNotePath(path);
    const target = sidecarPath(this.folder(), key);
    const adapter = this.adapter();
    try {
      if (await adapter.exists(target)) {
        if (this.keepDeleted()) {
          await this.ensureFolder(`${this.folder()}/trash`);
          await adapter.rename(target, trashPath(this.folder(), key));
        } else {
          await adapter.remove(target);
        }
      }
    } catch (error) {
      console.warn("[Reading Margin] Could not remove sidecar", error);
    }
    this.cache.delete(key);
    this.allCache = null;
    this.markWrite(key);
  }

  async handleRename(file: TFile, oldPath: string): Promise<void> {
    const oldKey = normalizeNotePath(oldPath);
    const newKey = normalizeNotePath(file.path);
    if (oldKey === newKey) return;
    await this.ensureProgressMigrated();
    const adapter = this.adapter();
    const oldSidecar = sidecarPath(this.folder(), oldKey);
    const newSidecar = sidecarPath(this.folder(), newKey);
    try {
      if (await adapter.exists(oldSidecar)) {
        await this.ensureFolder(newSidecar.slice(0, newSidecar.lastIndexOf("/")));
        await adapter.rename(oldSidecar, newSidecar);
        const loaded = this.cache.get(oldKey);
        this.cache.delete(oldKey);
        if (loaded) {
          loaded.source = newKey;
          this.cache.set(newKey, loaded);
          await this.save(newKey, loaded, false);
        }
      }
    } catch (error) {
      console.warn("[Reading Margin] Could not move annotations after rename", error);
    }
    await this.renameProgress(oldKey, newKey);
    this.allCache = null;
  }

  async handleDelete(path: string): Promise<void> {
    await this.removeSidecar(path);
    await this.removeProgress(normalizeNotePath(path));
  }

  /**
   * Moves every file under `from` into `to` (used to leave the legacy hidden
   * `.reading-margin` folder, which Obsidian Sync never uploads). Existing
   * target files are kept; missing ones are renamed across.
   */
  async migrateFolder(from: string, to: string): Promise<boolean> {
    const adapter = this.adapter();
    const source = normalizeFolder(from, ".reading-margin");
    const target = normalizeFolder(to, "reading-margin");
    if (source === target) return false;
    try {
      if (!(await adapter.exists(source))) return false;
    } catch {
      return false;
    }
    let moved = false;
    const walk = async (folder: string): Promise<void> => {
      const listing = await adapter.list(folder);
      for (const file of listing.files || []) {
        const rel = file.slice(source.length + 1);
        const dest = `${target}/${rel}`;
        const slash = dest.lastIndexOf("/");
        if (slash > 0) await this.ensureFolder(dest.slice(0, slash));
        try {
          if (!(await adapter.exists(dest))) {
            await adapter.rename(file, dest);
            moved = true;
          }
        } catch (error) {
          console.warn(`[Reading Margin] Could not move ${file}`, error);
        }
      }
      for (const child of listing.folders || []) await walk(child);
    };
    try {
      await walk(source);
    } catch (error) {
      console.warn("[Reading Margin] Could not migrate annotation folder", error);
    }
    if (moved) this.clearCache();
    return moved;
  }

  async scanAll(force = false): Promise<VaultHighlightEntry[]> {
    if (!force && this.allCache && Date.now() - this.allCache.at < 4000) return this.allCache.entries;
    const root = `${this.folder()}/files`;
    const adapter = this.adapter();
    const files: string[] = [];

    const walk = async (folder: string): Promise<void> => {
      if (!(await adapter.exists(folder))) return;
      const listing = await adapter.list(folder);
      for (const child of listing.files || []) {
        if (child.endsWith(".json") && !child.endsWith(".bak")) files.push(child);
      }
      for (const child of listing.folders || []) await walk(child);
    };

    try {
      await walk(root);
    } catch (error) {
      console.warn("[Reading Margin] Could not scan annotation folder", error);
    }

    const entries: VaultHighlightEntry[] = [];
    for (const file of files) {
      const notePath = normalizeNotePath(file.slice(root.length + 1, -".json".length));
      const data = await this.load(notePath);
      if (!data) continue;
      for (const highlight of data.highlights) entries.push({ source: notePath, highlight });
    }

    entries.sort((a, b) => b.highlight.updatedAt - a.highlight.updatedAt);
    this.allCache = { at: Date.now(), entries };
    return entries;
  }

  invalidateAll(): void {
    this.allCache = null;
  }

  clearCache(): void {
    this.cache.clear();
    this.loads.clear();
    this.allCache = null;
  }

  clearNoteCache(path: string): void {
    this.cache.delete(normalizeNotePath(path));
    this.allCache = null;
  }

  private markWrite(path: string): void {
    const key = normalizeNotePath(path);
    this.recentWrites.set(key, Date.now());
    if (this.recentWrites.size > 300) {
      const cutoff = Date.now() - 5000;
      for (const [entry, at] of this.recentWrites) {
        if (at < cutoff) this.recentWrites.delete(entry);
      }
    }
  }

  wasRecentlyWritten(path: string): boolean {
    const at = this.recentWrites.get(normalizeNotePath(path));
    return Boolean(at && Date.now() - at < 1800);
  }

  getScanned(): VaultHighlightEntry[] {
    return this.allCache?.entries || [];
  }

  // ---------- Reading position (one file per note) ----------

  /**
   * Older builds kept every note's scroll ratio in a single `progress.json`.
   * Split it into per-note files once per session, so two devices editing
   * different notes no longer overwrite each other's position.
   */
  private ensureProgressMigrated(): Promise<void> {
    if (!this.progressMigrated) {
      this.progressMigrated = this.migrateProgressFile().catch((error) => {
        console.warn("[Reading Margin] Could not migrate reading positions", error);
      });
    }
    return this.progressMigrated;
  }

  private async migrateProgressFile(): Promise<void> {
    const adapter = this.adapter();
    const legacy = progressPath(this.folder());
    try {
      if (!(await adapter.exists(legacy))) return;
    } catch {
      return;
    }
    let parsed: ProgressFile | null = null;
    try {
      parsed = JSON.parse(await adapter.read(legacy)) as ProgressFile;
    } catch (error) {
      console.warn("[Reading Margin] Could not read legacy reading positions", error);
    }
    const notes = parsed && parsed.notes && typeof parsed.notes === "object" ? parsed.notes : {};
    await this.ensureFolder(progressFolder(this.folder()));
    for (const [notePath, record] of Object.entries(notes)) {
      if (!record || !Number.isFinite(record.ratio)) continue;
      const key = normalizeNotePath(notePath);
      const target = progressPathFor(this.folder(), key);
      try {
        if (await adapter.exists(target)) continue;
        const slash = target.lastIndexOf("/");
        if (slash > 0) await this.ensureFolder(target.slice(0, slash));
        const file: PositionFile = {
          version: 1,
          source: key,
          ratio: Math.max(0, Math.min(1, Number(record.ratio))),
          updatedAt: Number(record.updatedAt) || Date.now(),
        };
        await adapter.write(target, JSON.stringify(file, null, 2));
        this.progressCache.set(key, { ratio: file.ratio, updatedAt: file.updatedAt });
        this.progressKnown.add(key);
      } catch (error) {
        console.warn(`[Reading Margin] Could not migrate position for ${key}`, error);
      }
    }
    try {
      await adapter.remove(legacy);
    } catch {
      // Leaving the legacy file behind is harmless; it is skipped once it is gone.
    }
  }

  private async readPositionFile(key: string): Promise<PositionRecord | null> {
    if (this.progressKnown.has(key)) return this.progressCache.get(key) ?? null;
    const pending = this.progressLoads.get(key);
    if (pending) return pending;
    const promise = (async () => {
      const target = progressPathFor(this.folder(), key);
      try {
        if (!(await this.adapter().exists(target))) return null;
        const parsed = JSON.parse(await this.adapter().read(target)) as Partial<PositionFile>;
        if (!parsed || !Number.isFinite(parsed.ratio)) return null;
        const record: PositionRecord = {
          ratio: Math.max(0, Math.min(1, Number(parsed.ratio))),
          updatedAt: Number(parsed.updatedAt) || Date.now(),
        };
        this.progressCache.set(key, record);
        return record;
      } catch (error) {
        console.warn(`[Reading Margin] Could not read reading position for ${key}`, error);
        return null;
      } finally {
        this.progressKnown.add(key);
        this.progressLoads.delete(key);
      }
    })();
    this.progressLoads.set(key, promise);
    return promise;
  }

  async position(path: string): Promise<PositionRecord | null> {
    await this.ensureProgressMigrated();
    return this.readPositionFile(normalizeNotePath(path));
  }

  async setPosition(path: string, ratio: number): Promise<void> {
    if (!Number.isFinite(ratio)) return;
    await this.ensureProgressMigrated();
    const key = normalizeNotePath(path);
    this.progressCache.set(key, {
      ratio: Math.max(0, Math.min(1, ratio)),
      updatedAt: Date.now(),
    });
    this.progressKnown.add(key);
    this.progressDirty.add(key);
    if (this.progressTimer != null) window.clearTimeout(this.progressTimer);
    this.progressTimer = window.setTimeout(() => {
      this.progressTimer = null;
      void this.flushProgress();
    }, 700);
  }

  async flushProgress(): Promise<void> {
    if (this.progressTimer != null) {
      window.clearTimeout(this.progressTimer);
      this.progressTimer = null;
    }
    await this.ensureProgressMigrated();
    if (!this.progressDirty.size) return;
    const keys = [...this.progressDirty];
    this.progressDirty.clear();
    const adapter = this.adapter();
    await this.ensureFolder(progressFolder(this.folder()));
    for (const key of keys) {
      const record = this.progressCache.get(key);
      if (!record) continue;
      const target = progressPathFor(this.folder(), key);
      const slash = target.lastIndexOf("/");
      try {
        if (slash > 0) await this.ensureFolder(target.slice(0, slash));
        const file: PositionFile = {
          version: 1,
          source: key,
          ratio: record.ratio,
          updatedAt: record.updatedAt,
        };
        await adapter.write(target, JSON.stringify(file, null, 2));
      } catch (error) {
        console.warn(`[Reading Margin] Could not save reading position for ${key}`, error);
        this.progressDirty.add(key);
      }
    }
  }

  private async renameProgress(oldKey: string, newKey: string): Promise<void> {
    const adapter = this.adapter();
    const oldTarget = progressPathFor(this.folder(), oldKey);
    const newTarget = progressPathFor(this.folder(), newKey);
    try {
      if (await adapter.exists(oldTarget)) {
        const slash = newTarget.lastIndexOf("/");
        if (slash > 0) await this.ensureFolder(newTarget.slice(0, slash));
        await adapter.rename(oldTarget, newTarget);
      }
    } catch (error) {
      console.warn("[Reading Margin] Could not move reading position after rename", error);
    }
    const record = this.progressCache.get(oldKey);
    this.progressCache.delete(oldKey);
    this.progressKnown.delete(oldKey);
    this.progressDirty.delete(oldKey);
    if (record) {
      this.progressCache.set(newKey, record);
      this.progressKnown.add(newKey);
    }
  }

  private async removeProgress(key: string): Promise<void> {
    const target = progressPathFor(this.folder(), key);
    try {
      if (await this.adapter().exists(target)) await this.adapter().remove(target);
    } catch (error) {
      console.warn("[Reading Margin] Could not remove reading position", error);
    }
    this.progressCache.delete(key);
    this.progressDirty.delete(key);
    this.progressKnown.add(key);
  }
}