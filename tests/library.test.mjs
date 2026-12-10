import test from "node:test";
import assert from "node:assert/strict";

const { buildLibrary } = await import("./.build/library.mjs");

function entry(source, id, updatedAt, extra = {}) {
  return {
    source,
    highlight: {
      id,
      color: extra.color || "red",
      note: extra.note || "",
      tags: extra.tags,
      createdAt: updatedAt,
      updatedAt,
      anchor: { quote: extra.quote || `quote-${id}`, prefix: "", suffix: "", heading: [], offset: 0 },
    },
  };
}

test("groups highlights per note and counts notes with margin notes", () => {
  const entries = [
    entry("a/甲.md", "1", 10),
    entry("a/甲.md", "2", 20, { note: "有想法" }),
    entry("乙.md", "3", 5),
  ];
  const lib = buildLibrary(entries);
  assert.deepEqual(lib.map((note) => note.path).sort(), ["a/甲.md", "乙.md"].sort());
  const jia = lib.find((note) => note.path === "a/甲.md");
  assert.equal(jia.title, "甲");
  assert.equal(jia.highlightCount, 2);
  assert.equal(jia.noteCount, 1);
  assert.equal(jia.lastUpdated, 20);
});

test("reads progress and last-read from the position map", () => {
  const entries = [entry("甲.md", "1", 10)];
  const progress = { "甲.md": { ratio: 0.42, updatedAt: 999 } };
  const [note] = buildLibrary(entries, progress);
  assert.equal(note.progress, 0.42);
  assert.equal(note.lastRead, 999);
});

test("notes without a saved position report null progress", () => {
  const [note] = buildLibrary([entry("甲.md", "1", 10)]);
  assert.equal(note.progress, null);
  assert.equal(note.lastRead, null);
});

test("sorts by last read desc, then last update desc", () => {
  const entries = [entry("a.md", "1", 100), entry("b.md", "2", 50), entry("c.md", "3", 900)];
  const progress = { "b.md": { ratio: 0.1, updatedAt: 500 } };
  const lib = buildLibrary(entries, progress);
  // b read most recently; among unread, c (updated 900) before a (100).
  assert.deepEqual(lib.map((note) => note.path), ["b.md", "c.md", "a.md"]);
});

test("query filters by title, quote, note and tag", () => {
  const entries = [
    entry("甲.md", "1", 10, { quote: "岛屿与密室" }),
    entry("乙.md", "2", 20, { note: "关键词在这里" }),
    entry("丙.md", "3", 30, { tags: ["论证"] }),
    entry("丁.md", "4", 40, { quote: "无关" }),
  ];
  assert.deepEqual(buildLibrary(entries, {}, { query: "乙" }).map((n) => n.path), ["乙.md"]);
  assert.deepEqual(buildLibrary(entries, {}, { query: "岛屿" }).map((n) => n.path), ["甲.md"]);
  assert.deepEqual(buildLibrary(entries, {}, { query: "关键词" }).map((n) => n.path), ["乙.md"]);
  assert.deepEqual(buildLibrary(entries, {}, { query: "论证" }).map((n) => n.path), ["丙.md"]);
  assert.equal(buildLibrary(entries, {}, { query: "不存在" }).length, 0);
});

test("empty input yields an empty library", () => {
  assert.deepEqual(buildLibrary([]), []);
});

test("sort by highlight count", () => {
  const entries = [
    entry("一.md", "a", 10),
    entry("二.md", "b", 10), entry("二.md", "c", 10), entry("二.md", "d", 10),
    entry("三.md", "e", 10), entry("三.md", "f", 10),
  ];
  assert.deepEqual(buildLibrary(entries, {}, { sort: "count" }).map((n) => n.path), ["二.md", "三.md", "一.md"]);
});

test("sort by reading progress, unread last", () => {
  const entries = [entry("a.md", "1", 10), entry("b.md", "2", 10), entry("c.md", "3", 10)];
  const progress = { "a.md": { ratio: 0.2, updatedAt: 1 }, "b.md": { ratio: 0.9, updatedAt: 1 } };
  assert.deepEqual(buildLibrary(entries, progress, { sort: "progress" }).map((n) => n.path), ["b.md", "a.md", "c.md"]);
});

test("sort by title", () => {
  const entries = [entry("乙.md", "1", 10), entry("甲.md", "2", 10), entry("丙.md", "3", 10)];
  const titles = buildLibrary(entries, {}, { sort: "title" }).map((n) => n.title);
  assert.deepEqual(titles, [...titles].sort((a, b) => a.localeCompare(b)));
});

test("only notes with margin notes when asked", () => {
  const entries = [entry("有.md", "1", 10, { note: "想法" }), entry("无.md", "2", 20)];
  assert.deepEqual(buildLibrary(entries, {}, { onlyNotes: true }).map((n) => n.path), ["有.md"]);
});
