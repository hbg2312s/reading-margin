import test from "node:test";
import assert from "node:assert/strict";
import { buildNormIndex, createAnchor, findRange, normalizeText } from "./.build/anchor.mjs";
import { paintRuns } from "./.build/paint.mjs";
import { buildSourceIndex, rawOffsetToText, textOffsetToRaw } from "./.build/source-index.mjs";
import { headingPathFromSource } from "./.build/headings.mjs";

const doc = "英国有柯南·道尔与阿加莎·克里斯蒂，日本有江户川乱步。\n\n岛屿本身就是大自然提前完成的密室。海洋清晰地划定了内部与外部。";

function anchorFor(text, quote, heading = []) {
  const from = text.indexOf(quote);
  assert.ok(from >= 0, `quote not found in fixture: ${quote}`);
  return createAnchor({ rawDoc: text, from, to: from + quote.length, heading });
}

test("exact match finds a unique passage", () => {
  const index = buildNormIndex(doc);
  const anchor = anchorFor(doc, "岛屿本身就是大自然提前完成的密室");
  const range = findRange(index, anchor);
  assert.ok(range);
  assert.equal(index.norm.slice(range.from, range.to), "岛屿本身就是大自然提前完成的密室");
  assert.equal(range.method, "exact");
});

test("duplicate quotes are told apart by surrounding context", () => {
  const text = "前半句重复文字，中间无关内容，另一处也有重复文字，结束。";
  const index = buildNormIndex(text);
  const first = createAnchor({ rawDoc: text, from: text.indexOf("重复文字"), to: text.indexOf("重复文字") + 4, heading: [] });
  const second = createAnchor({ rawDoc: text, from: text.lastIndexOf("重复文字"), to: text.lastIndexOf("重复文字") + 4, heading: [] });
  const firstRange = findRange(index, first);
  const secondRange = findRange(index, second);
  assert.ok(firstRange && secondRange);
  assert.ok(firstRange.from < secondRange.from, "context should keep the two occurrences apart");
});

test("anchor survives text inserted before it", () => {
  const index = buildNormIndex("新增的一段话。" + doc);
  const anchor = anchorFor(doc, "日本有江户川乱步");
  const range = findRange(index, anchor);
  assert.ok(range);
  assert.equal(index.norm.slice(range.from, range.to), "日本有江户川乱步");
});

test("line breaks and spaces in Markdown still match rendered text", () => {
  const raw = "推理小说的首要前提是一个\n有限的系统：有限的空间、有限的人数。";
  const index = buildNormIndex(raw);
  const anchor = createAnchor({ rawDoc: "推理小说的首要前提是一个有限的系统：有限的空间、有限的人数。", from: 0, to: 17, heading: [] });
  const range = findRange(index, anchor);
  assert.ok(range);
  assert.equal(index.norm.slice(range.from, range.to).replace(/\s+/g, ""), "推理小说的首要前提是一个有限的系统");
  assert.equal(range.method, "compact");
});

test("missing spaces fall back to compact matching", () => {
  const index = buildNormIndex("岛屿本身 就是大自然 提前完成的密室。");
  const anchor = createAnchor({ rawDoc: "岛屿本身就是大自然提前完成的密室。", from: 0, to: 16, heading: [] });
  const range = findRange(index, anchor);
  assert.ok(range);
  assert.equal(range.method, "compact");
});

test("rewritten passages become orphans instead of landing elsewhere", () => {
  const index = buildNormIndex("完全不同的内容，原文已经被彻底改写了，没有任何相似段落。");
  const anchor = anchorFor(doc, "岛屿本身就是大自然提前完成的密室");
  assert.equal(findRange(index, anchor), null);
});

test("bold markers are stripped but the text offsets stay usable", () => {
  const raw = "这是**重点**内容，后面还有文字。";
  const source = buildSourceIndex(raw);
  assert.equal(source.text.replace(/\n/g, ""), "这是重点内容，后面还有文字。");
  const start = rawOffsetToText(source, raw.indexOf("重点"));
  const end = rawOffsetToText(source, raw.indexOf("重点") + 4);
  assert.equal(source.text.slice(start, end), "重点");
  const back = textOffsetToRaw(source, source.text.indexOf("内容"));
  assert.equal(raw[back], "内");
});

test("frontmatter, fence markers, links and hash prefixes are stripped from source text", () => {
  const raw = [
    "---",
    "title: test",
    "---",
    "# 标题",
    "",
    "正文 [链接文字](https://example.com) 和 **加粗**。",
    "```js",
    "const hidden = 1;",
    "```",
    "结尾",
  ].join("\n");
  const source = buildSourceIndex(raw);
  assert.ok(!source.text.includes("title: test"));
  assert.ok(!source.text.includes("```"));
  assert.ok(source.text.includes("const hidden = 1;"));
  assert.ok(!source.text.includes("https://"));
  assert.ok(source.text.includes("链接文字"));
  assert.ok(source.text.includes("加粗"));
  assert.ok(source.text.includes("标题"));
});

test("heading path uses the nearest heading stack", () => {
  const raw = "# 一\n\n## 二\n\n正文\n\n### 三\n\n更多";
  const path = headingPathFromSource(raw, raw.indexOf("更多"));
  assert.deepEqual(path, ["一", "二", "三"]);
});

test("overlapping highlights paint the most recently updated one on top", () => {
  const runs = paintRuns([
    { id: "a", color: "yellow", from: 0, to: 10, updatedAt: 1 },
    { id: "b", color: "red", from: 4, to: 14, updatedAt: 2 },
  ]);
  assert.deepEqual(
    runs.map((run) => [run.from, run.to, run.id]),
    [[0, 4, "a"], [4, 14, "b"]]
  );
});

test("normalizeText collapses whitespace", () => {
  assert.equal(normalizeText("  你好\n\n世界  "), "你好 世界");
});

test("long passages with edits still resolve with fuzzy matching", () => {
  const index = buildNormIndex(doc);
  const anchor = anchorFor(doc, "岛屿本身就是大自然提前完成的密室。海洋清晰地划定了内部与外部");
  anchor.quote = anchor.quote.replace("提前完成的", "预先完成的");
  const range = findRange(index, anchor);
  assert.ok(range);
  assert.equal(range.method, "fuzzy");
});

test("fuzzy matching honours an exhausted search budget", () => {
  const index = buildNormIndex(doc);
  const anchor = anchorFor(doc, "岛屿本身就是大自然提前完成的密室。海洋清晰地划定了内部与外部");
  anchor.quote = anchor.quote.replace("提前完成的", "预先完成的");
  assert.ok(findRange(index, anchor));
  assert.equal(findRange(index, anchor, { remaining: 0 }), null);
});

test("compact matching still resolves with a reusable compact index", () => {
  const index = buildNormIndex("今天本身 就是大自然 提前完成的密室。");
  const anchor = createAnchor({ rawDoc: "今天本身就是大自然提前完成的密室。", from: 0, to: 16, heading: [] });
  const first = findRange(index, anchor);
  const second = findRange(index, anchor);
  assert.ok(first && second);
  assert.equal(first.method, "compact");
  assert.deepEqual([first.from, first.to], [second.from, second.to]);
});