import test from "node:test";
import assert from "node:assert/strict";
import { baseName, notePathFromProgress, normalizeFolder, progressFolder, progressPath, progressPathFor, sidecarPath, trashPath } from "./.build/paths.mjs";
import { notePathFromSidecar } from "./.build/sidecar-path.mjs";
import { buildExportMarkdown, highlightsClipboard } from "./.build/export-markdown.mjs";

test("sidecar paths mirror the note path", () => {
  assert.equal(sidecarPath(".reading-margin", "未整理文章/已整理/文章.md"), ".reading-margin/files/未整理文章/已整理/文章.md.json");
  assert.equal(sidecarPath("/.reading-margin/", "笔记.md"), ".reading-margin/files/笔记.md.json");
});

test("folder names are normalized", () => {
  assert.equal(normalizeFolder("  \\data\\\\anno/ "), "data/anno");
  assert.equal(normalizeFolder("", ".reading-margin"), ".reading-margin");
});

test("trash keeps the note path recognizable", () => {
  const path = trashPath(".reading-margin", "a/b/c.md", 123);
  assert.equal(path, ".reading-margin/trash/123-a__b__c.md.json");
});

test("progress lives beside the annotation files", () => {
  assert.equal(progressPath(".reading-margin"), ".reading-margin/progress.json");
});

test("progress is stored one file per note and maps back to the note", () => {
  assert.equal(progressFolder("reading-margin"), "reading-margin/progress");
  assert.equal(progressPathFor("reading-margin", "未整理文章/已整理/文章.md"), "reading-margin/progress/未整理文章/已整理/文章.md.json");
  assert.equal(notePathFromProgress("reading-margin", "reading-margin/progress/a/b.md.json"), "a/b.md");
  assert.equal(notePathFromProgress("reading-margin", "reading-margin/progress.json"), null);
  assert.equal(notePathFromProgress("reading-margin", "notes/a.md.json"), null);
});

test("basename drops folder and extension", () => {
  assert.equal(baseName("a/b/文章.md"), "文章");
});

test("sidecar paths map back to note paths", () => {
  assert.equal(notePathFromSidecar(".reading-margin", ".reading-margin/files/a/b.md.json"), "a/b.md");
  assert.equal(notePathFromSidecar(".reading-margin", ".reading-margin/files/b.md.json"), "b.md");
  assert.equal(notePathFromSidecar(".reading-margin", ".reading-margin/progress.json"), null);
  assert.equal(notePathFromSidecar(".reading-margin", "notes/a.md.json"), null);
});

const highlights = [
  {
    id: "b",
    color: "green",
    note: "第二个想法",
    createdAt: 2,
    updatedAt: 2,
    anchor: { quote: "第二段", prefix: "", suffix: "", heading: ["二"], offset: 50, fromRaw: 0, toRaw: 3 },
  },
  {
    id: "a",
    color: "red",
    note: "",
    createdAt: 1,
    updatedAt: 1,
    anchor: { quote: "第一段", prefix: "", suffix: "", heading: ["一"], offset: 10, fromRaw: 0, toRaw: 0 },
  },
];

const settings = { includeNoteInExport: true };
const labels = {
  title: (name) => `${name} · 标注`,
  source: "来源",
  count: (count) => `${count} 条标注`,
  note: "旁注",
  color: (key) => ({ red: "重点", green: "概念" }[key] || key),
  body: "正文",
};

test("export keeps document order, headings, quotes and notes", () => {
  const markdown = buildExportMarkdown(highlights, "文章", "a/文章.md", settings, labels);
  assert.ok(markdown.indexOf("第一段") < markdown.indexOf("第二段"));
  assert.ok(markdown.includes("## 一"));
  assert.ok(markdown.includes("## 二"));
  assert.ok(markdown.includes("> [!quote] 重点"));
  assert.ok(markdown.includes("第二个想法"));
  assert.ok(markdown.includes("source: \"[[a/文章.md]]\""));
});

test("export omits notes when disabled", () => {
  const markdown = buildExportMarkdown(highlights, "文章", "a/文章.md", { includeNoteInExport: false }, labels);
  assert.ok(!markdown.includes("第二个想法"));
  assert.ok(markdown.includes("> [!quote] 概念"));
});

test("clipboard output is plain Markdown quotes", () => {
  const text = highlightsClipboard(highlights, "a/文章.md", true);
  assert.ok(text.includes("> 第一段"));
  assert.ok(text.includes("第二个想法"));
  assert.ok(!text.includes("<small>"));
});