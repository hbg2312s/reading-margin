import test from "node:test";
import assert from "node:assert/strict";
import { createAnchor } from "./.build/anchor.mjs";
import { mergeNewHighlight } from "./.build/overlap.mjs";

function makeIdFactory() {
  let n = 0;
  return () => `id-${++n}`;
}

function highlightFor(text, quote, color, note = "") {
  const from = text.indexOf(quote);
  assert.ok(from >= 0, `quote not found: ${quote}`);
  return {
    id: `h-${color}-${from}`,
    color,
    note,
    createdAt: 1,
    updatedAt: 1,
    anchor: createAnchor({ rawDoc: text, from, to: from + quote.length, heading: [] }),
  };
}

test("a selection that fully contains an existing highlight absorbs it", () => {
  const text = "一二三四五六七八九十。";
  const existing = highlightFor(text, "一二三", "red");
  const incoming = highlightFor(text, "一二三四五六", "yellow");
  const outcome = mergeNewHighlight([existing], incoming, text, makeIdFactory());
  assert.equal(outcome.highlights.length, 1);
  assert.equal(outcome.highlights[0].color, "yellow");
  assert.equal(outcome.highlights[0].anchor.quote, "一二三四五六");
  assert.deepEqual(outcome.removedIds, ["h-red-0"]);
});

test("the absorbed highlight's note is carried onto the merged highlight", () => {
  const text = "一二三四五六七八九十。";
  const existing = highlightFor(text, "一二三", "red", "旧旁注");
  const incoming = highlightFor(text, "一二三四五六", "yellow");
  const outcome = mergeNewHighlight([existing], incoming, text, makeIdFactory());
  assert.equal(outcome.highlights.length, 1);
  assert.equal(outcome.highlights[0].note, "旧旁注");
});

test("a partially overlapping highlight is trimmed, keeping its colour", () => {
  const text = "一二三四五六七八九十。";
  const existing = highlightFor(text, "三四五六", "red");
  const incoming = highlightFor(text, "五六七八", "yellow");
  const outcome = mergeNewHighlight([existing], incoming, text, makeIdFactory());
  const quotes = outcome.highlights.map((h) => `${h.anchor.quote}:${h.color}`).sort();
  assert.deepEqual(quotes, ["三四:red", "五六七八:yellow"]);
});

test("a new highlight inside an existing one splits it into two pieces", () => {
  const text = "一二三四五六七八九十。";
  const existing = highlightFor(text, "一二三四五六七八", "red");
  const incoming = highlightFor(text, "三四五", "blue");
  const outcome = mergeNewHighlight([existing], incoming, text, makeIdFactory());
  const quotes = outcome.highlights.map((h) => `${h.anchor.quote}:${h.color}`).sort();
  assert.deepEqual(quotes, ["一二:red", "三四五:blue", "六七八:red"]);
});

test("non-overlapping highlights are left untouched", () => {
  const text = "一二三四五六七八九十。";
  const a = highlightFor(text, "一二", "red");
  const b = highlightFor(text, "七八九", "green");
  const incoming = highlightFor(text, "五六", "yellow");
  const outcome = mergeNewHighlight([a, b], incoming, text, makeIdFactory());
  assert.equal(outcome.highlights.length, 3);
  assert.deepEqual(outcome.removedIds, []);
});

test("recolouring exactly the same passage does not duplicate it", () => {
  const text = "一二三四五六七八九十。";
  const existing = highlightFor(text, "三四五", "red");
  const incoming = highlightFor(text, "三四五", "green");
  const outcome = mergeNewHighlight([existing], incoming, text, makeIdFactory());
  assert.equal(outcome.highlights.length, 1);
  assert.equal(outcome.highlights[0].color, "green");
});

test("a pinned highlight stays pinned after being absorbed", () => {
  const text = "一二三四五六七八九十。";
  const existing = highlightFor(text, "一二三", "red");
  existing.pinned = true;
  const incoming = highlightFor(text, "一二三四五六", "yellow");
  const outcome = mergeNewHighlight([existing], incoming, text, makeIdFactory());
  assert.equal(outcome.highlights.length, 1);
  assert.equal(outcome.highlights[0].pinned, true);
});
