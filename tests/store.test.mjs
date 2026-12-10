import test from "node:test";
import assert from "node:assert/strict";

if (!globalThis.window) {
  globalThis.window = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };
}

const { MarginStore } = await import("./.build/store.mjs");

function fakeVault() {
  const files = new Map();
  const directories = new Set([""]);
  const writes = [];
  const renames = [];

  const adapter = {
    async exists(path) {
      return files.has(path) || directories.has(path);
    },
    async read(path) {
      if (!files.has(path)) throw new Error(`missing ${path}`);
      return files.get(path);
    },
    async write(path, content) {
      const parent = path.slice(0, path.lastIndexOf("/"));
      if (parent) directories.add(parent);
      files.set(path, content);
      writes.push(path);
    },
    async mkdir(path) {
      directories.add(path);
    },
    async rename(from, to) {
      if (!files.has(from)) throw new Error(`missing ${from}`);
      const content = files.get(from);
      files.delete(from);
      files.set(to, content);
      renames.push([from, to]);
    },
    async remove(path) {
      files.delete(path);
    },
    async list(path) {
      const prefix = path ? `${path}/` : "";
      const direct = new Set();
      const folders = new Set();
      for (const key of files.keys()) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        const slash = rest.indexOf("/");
        if (slash < 0) direct.add(key);
        else folders.add(prefix + rest.slice(0, slash));
      }
      return { files: [...direct], folders: [...folders] };
    },
  };

  return { app: { vault: { adapter } }, files, directories, writes, renames };
}

function highlight(id, text, updatedAt = 1) {
  return {
    id,
    color: "red",
    note: "",
    createdAt: updatedAt,
    updatedAt,
    anchor: { quote: text, prefix: "", suffix: "", heading: [], offset: 0 },
  };
}

test("adding a highlight writes only a JSON sidecar", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  assert.ok(vault.files.has(".reading-margin/files/文章.md.json"));
  assert.ok(vault.writes.every((path) => path.endsWith(".json")));
  assert.ok(!vault.writes.some((path) => path.endsWith(".md")));
  const data = JSON.parse(vault.files.get(".reading-margin/files/文章.md.json"));
  assert.equal(data.source, "文章.md");
  assert.equal(data.highlights.length, 1);
});

test("updates and removals stay in the sidecar", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  await store.update("文章.md", "a", { note: "想法", color: "green" });
  let data = await store.load("文章.md", true);
  assert.equal(data.highlights[0].note, "想法");
  assert.equal(data.highlights[0].color, "green");

  await store.add("文章.md", highlight("b", "另一段"));
  await store.remove("文章.md", "b");
  data = await store.load("文章.md", true);
  assert.equal(data.highlights.length, 1);
});

test("removing the last highlight keeps a trash copy", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  await store.remove("文章.md", "a");
  assert.ok([...vault.files.keys()].some((path) => path.startsWith(".reading-margin/trash/")));
  assert.equal(store.getCached("文章.md"), null);
});

test("rename moves annotations with the note", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("旧目录/文章.md", highlight("a", "一段话"));
  await store.handleRename({ path: "新目录/文章.md" }, "旧目录/文章.md");
  assert.ok(vault.files.has(".reading-margin/files/新目录/文章.md.json"));
  assert.ok(!vault.files.has(".reading-margin/files/旧目录/文章.md.json"));
});

test("deleting a note follows the keep setting", async () => {
  const kept = fakeVault();
  const keepStore = new MarginStore(kept.app, () => ".reading-margin", () => true, () => {});
  await keepStore.add("文章.md", highlight("a", "一段话"));
  await keepStore.handleDelete("文章.md");
  assert.ok([...kept.files.keys()].some((path) => path.startsWith(".reading-margin/trash/")));

  const removed = fakeVault();
  const removeStore = new MarginStore(removed.app, () => ".reading-margin", () => false, () => {});
  await removeStore.add("文章.md", highlight("a", "一段话"));
  await removeStore.handleDelete("文章.md");
  assert.ok(![...removed.files.keys()].some((path) => path.includes("文章.md")));
});

test("vault scan lists every stored highlight", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("a.md", highlight("a", "甲"));
  await store.add("子目录/b.md", highlight("b", "乙"));
  const entries = await store.scanAll(true);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((entry) => entry.source).sort(), ["a.md", "子目录/b.md"]);
});

test("reading positions are saved per note beside the annotation files", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.setPosition("长文.md", 0.42);
  await store.flushProgress();
  assert.ok(vault.files.has(".reading-margin/progress/长文.md.json"));
  const raw = JSON.parse(vault.files.get(".reading-margin/progress/长文.md.json"));
  assert.equal(raw.ratio, 0.42);
  assert.equal(raw.source, "长文.md");
  const position = await store.position("长文.md");
  assert.equal(position.ratio, 0.42);
});

test("each note keeps its own reading position file", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.setPosition("a.md", 0.1);
  await store.setPosition("子目录/b.md", 0.9);
  await store.flushProgress();
  assert.equal(JSON.parse(vault.files.get(".reading-margin/progress/a.md.json")).ratio, 0.1);
  assert.equal(JSON.parse(vault.files.get(".reading-margin/progress/子目录/b.md.json")).ratio, 0.9);
  assert.ok(vault.writes.every((path) => path.endsWith(".json")));
});

test("legacy progress.json is split into per-note files", async () => {
  const vault = fakeVault();
  vault.files.set(
    ".reading-margin/progress.json",
    JSON.stringify({ version: 1, notes: { "长文.md": { ratio: 0.4, updatedAt: 5 }, "另一篇.md": { ratio: 0.8, updatedAt: 6 } } })
  );
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  const position = await store.position("长文.md");
  assert.equal(position.ratio, 0.4);
  assert.ok(vault.files.has(".reading-margin/progress/长文.md.json"));
  assert.ok(vault.files.has(".reading-margin/progress/另一篇.md.json"));
  assert.ok(!vault.files.has(".reading-margin/progress.json"));
  assert.equal((await store.position("另一篇.md")).ratio, 0.8);
});

test("rename moves the reading position with the note", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("旧目录/文章.md", highlight("a", "一段话"));
  await store.setPosition("旧目录/文章.md", 0.5);
  await store.flushProgress();
  await store.handleRename({ path: "新目录/文章.md" }, "旧目录/文章.md");
  assert.ok(vault.files.has(".reading-margin/progress/新目录/文章.md.json"));
  assert.ok(!vault.files.has(".reading-margin/progress/旧目录/文章.md.json"));
  assert.equal((await store.position("新目录/文章.md")).ratio, 0.5);
});

test("deleting a note removes its reading position", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  await store.setPosition("文章.md", 0.3);
  await store.flushProgress();
  assert.ok(vault.files.has(".reading-margin/progress/文章.md.json"));
  await store.handleDelete("文章.md");
  assert.ok(!vault.files.has(".reading-margin/progress/文章.md.json"));
  assert.equal(await store.position("文章.md"), null);
});

test("corrupt sidecars do not break the store", async () => {
  const vault = fakeVault();
  await vault.app.vault.adapter.write(".reading-margin/files/坏文件.md.json", "{not json");
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  const data = await store.load("坏文件.md");
  assert.equal(data, null);
});

test("own writes are marked recent and can be cleared for external changes", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  assert.equal(store.wasRecentlyWritten("文章.md"), true);
  store.clearNoteCache("文章.md");
  assert.equal(store.getCached("文章.md"), null);
  assert.ok(store.highlightsFor("文章.md") === null);
});

test("legacy hidden annotation folder migrates into a visible folder", async () => {
  const vault = fakeVault();
  vault.directories.add(".reading-margin");
  vault.directories.add(".reading-margin/files");
  vault.files.set(".reading-margin/files/文章.md.json", JSON.stringify({ version: 1, source: "文章.md", updatedAt: 1, highlights: [] }));
  vault.files.set(".reading-margin/progress.json", JSON.stringify({ version: 1, notes: {} }));
  const store = new MarginStore(vault.app, () => "reading-margin", () => true, () => {});
  const moved = await store.migrateFolder(".reading-margin", "reading-margin");
  assert.equal(moved, true);
  assert.ok(vault.files.has("reading-margin/files/文章.md.json"));
  assert.ok(vault.files.has("reading-margin/progress.json"));
  assert.ok(!vault.files.has(".reading-margin/files/文章.md.json"));
});
test("undo reverts adding a highlight (new note file is removed)", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  assert.ok(vault.files.has(".reading-margin/files/文章.md.json"));
  const undone = await store.undo();
  assert.deepEqual(undone, ["文章.md"]);
  assert.ok(!vault.files.has(".reading-margin/files/文章.md.json"));
  assert.equal(store.getCached("文章.md"), null);
});

test("undo reverts an edit and restores the previous fields", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  await store.update("文章.md", "a", { note: "新想法", color: "green" });
  assert.equal(store.getCached("文章.md").highlights[0].note, "新想法");
  await store.undo();
  const data = await store.load("文章.md", true);
  assert.equal(data.highlights[0].note, "");
  assert.equal(data.highlights[0].color, "red");
});

test("undo reverts a deletion", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  await store.add("文章.md", highlight("b", "另一段"));
  await store.remove("文章.md", "b");
  assert.equal((await store.load("文章.md", true)).highlights.length, 1);
  await store.undo();
  const data = await store.load("文章.md", true);
  assert.equal(data.highlights.length, 2);
  assert.ok(data.highlights.some((item) => item.id === "b"));
});

test("undo reverts a whole replaceAll (overlap merge)", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  await store.replaceAll("文章.md", [highlight("b", "合并后")]);
  assert.deepEqual((await store.load("文章.md", true)).highlights.map((item) => item.id), ["b"]);
  await store.undo();
  assert.deepEqual((await store.load("文章.md", true)).highlights.map((item) => item.id), ["a"]);
});

test("undo reverts a clear", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("文章.md", highlight("a", "一段话"));
  await store.add("文章.md", highlight("b", "另一段"));
  await store.clear("文章.md");
  assert.equal(store.getCached("文章.md"), null);
  await store.undo();
  const data = await store.load("文章.md", true);
  assert.equal(data.highlights.length, 2);
});

test("undoing an empty history returns null", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  assert.equal(store.canUndo(), false);
  assert.deepEqual(await store.undo(), []);
});

test("a grouped batch collapses into a single undo step", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("a.md", highlight("a1", "甲一"));
  await store.add("b.md", highlight("b1", "乙一"));
  store.beginHistoryGroup();
  await store.replaceAll("a.md", [highlight("a2", "甲二")]);
  await store.replaceAll("b.md", [highlight("b2", "乙二")]);
  store.endHistoryGroup();
  const paths = await store.undo();
  assert.deepEqual(paths.slice().sort(), ["a.md", "b.md"]);
  assert.deepEqual((await store.load("a.md", true)).highlights.map((item) => item.id), ["a1"]);
  assert.deepEqual((await store.load("b.md", true)).highlights.map((item) => item.id), ["b1"]);
  // The two introduces are still separate earlier steps.
  await store.undo();
  assert.equal(await store.load("b.md", true), null);
});

test("a group keeps only the first snapshot per note", async () => {
  const vault = fakeVault();
  const store = new MarginStore(vault.app, () => ".reading-margin", () => true, () => {});
  await store.add("a.md", highlight("a1", "甲一"));
  store.beginHistoryGroup();
  await store.update("a.md", "a1", { note: "第一步" });
  await store.update("a.md", "a1", { note: "第二步" });
  store.endHistoryGroup();
  await store.undo();
  const data = await store.load("a.md", true);
  assert.equal(data.highlights[0].note, "");
});
