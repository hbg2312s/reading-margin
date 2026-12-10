import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTags, parseTags, tagsToInput } from "./.build/tags.mjs";
import { createAnchor } from "./.build/anchor.mjs";
import { mergeNewHighlight } from "./.build/overlap.mjs";

test("normalizeTags trims, strips #, de-dupes and caps length", () => {
  assert.deepEqual(normalizeTags(["  #论证 ", "论证", "", "待复习", "a".repeat(40)]), ["论证", "待复习", "a".repeat(30)]);
});

test("parseTags accepts commas and full-width commas", () => {
  assert.deepEqual(parseTags("论证, 待复习，引用"), ["论证", "待复习", "引用"]);
});

test("tagsToInput round-trips through parseTags", () => {
  assert.deepEqual(parseTags(tagsToInput(["a", "b"])), ["a", "b"]);
});

test("mergeNewHighlight carries tags from absorbed highlights", () => {
  const text = "一二三四五六七八九十。";
  const from = text.indexOf("一二三");
  const existing = {
    id: "old",
    color: "red",
    note: "",
    tags: ["旧标签"],
    createdAt: 1,
    updatedAt: 1,
    anchor: createAnchor({ rawDoc: text, from, to: from + 3, heading: [] }),
  };
  const bFrom = text.indexOf("一二三四五六");
  const incoming = {
    id: "new",
    color: "yellow",
    note: "",
    tags: ["新标签"],
    createdAt: 2,
    updatedAt: 2,
    anchor: createAnchor({ rawDoc: text, from: bFrom, to: bFrom + 6, heading: [] }),
  };
  let n = 0;
  const outcome = mergeNewHighlight([existing], incoming, text, () => `id-${++n}`);
  assert.equal(outcome.highlights.length, 1);
  assert.deepEqual(outcome.highlights[0].tags.sort(), ["新标签", "旧标签"].sort());
});
