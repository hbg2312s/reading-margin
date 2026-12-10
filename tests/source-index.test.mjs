import test from "node:test";
import assert from "node:assert/strict";
import { buildSourceIndex, rawOffsetToText, textOffsetToRaw } from "./.build/source-index.mjs";

const squeeze = (text) => text.replace(/\s+/g, " ").trim();

test("fenced code content is kept but fence lines are dropped", () => {
  const doc = "# 标题\n\n```js\nconst total = items.length;\nreturn total;\n```\n\n收尾段落";
  const index = buildSourceIndex(doc);
  assert.ok(index.text.includes("const total = items.length;"));
  assert.ok(index.text.includes("return total;"));
  assert.ok(index.text.includes("收尾段落"));
  assert.ok(!index.text.includes("```"));
  assert.equal(squeeze(index.text), "标题 const total = items.length; return total; 收尾段落");
});

test("offsets inside a code block map back to the raw source", () => {
  const doc = "before\n```\nlet x = 42\n```\nafter";
  const index = buildSourceIndex(doc);
  const textAt = index.text.indexOf("42");
  assert.ok(textAt >= 0, "42 should be in the indexed text");
  const raw = textOffsetToRaw(index, textAt);
  assert.equal(doc.slice(raw, raw + 2), "42");
  assert.equal(rawOffsetToText(index, raw), textAt);
});

test("inline code content is kept without its backticks", () => {
  const index = buildSourceIndex("a `code` b");
  assert.equal(squeeze(index.text), "a code b");
  assert.ok(!index.text.includes("`"));
});

test("frontmatter and fenced code after it are both handled", () => {
  const doc = "---\ntitle: x\n---\n正文\n```\ncode line\n```";
  const index = buildSourceIndex(doc);
  assert.ok(!index.text.includes("title: x"));
  assert.ok(index.text.includes("正文"));
  assert.ok(index.text.includes("code line"));
  assert.ok(!index.text.includes("```"));
});
