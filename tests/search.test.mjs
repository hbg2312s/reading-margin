import test from "node:test";
import assert from "node:assert/strict";

const { parseSearch, matchesSearch, findMatches } = await import("./.build/search.mjs");

function h(extra = {}) {
  return {
    id: "x",
    color: extra.color || "red",
    note: extra.note || "",
    tags: extra.tags,
    createdAt: 1,
    updatedAt: 1,
    anchor: { quote: extra.quote || "", prefix: "", suffix: "", heading: extra.heading || [], offset: 0 },
  };
}

test("plain words are ANDed and lowercased", () => {
  const query = parseSearch("Hello World");
  assert.equal(query.text, "hello world");
  assert.ok(matchesSearch(query, h({ quote: "say Hello World today" })));
  assert.ok(!matchesSearch(query, h({ quote: "only hello" })));
});

test("tag: and color: tokens are extracted", () => {
  const query = parseSearch("tag:论证 color:green 岛屿");
  assert.deepEqual(query.tags, ["论证"]);
  assert.deepEqual(query.colors, ["green"]);
  assert.equal(query.text, "岛屿");
  assert.ok(matchesSearch(query, h({ color: "green", tags: ["论证"], quote: "岛屿" })));
  assert.ok(!matchesSearch(query, h({ color: "red", tags: ["论证"], quote: "岛屿" })));
});

test("multiple tags must all be present", () => {
  const query = parseSearch("tag:甲 tag:乙");
  assert.ok(matchesSearch(query, h({ tags: ["甲", "乙"] })));
  assert.ok(!matchesSearch(query, h({ tags: ["甲"] })));
});

test("whole-query regex compiles and matches", () => {
  const query = parseSearch("/(岛屿|密室)/i");
  assert.equal(query.regexError, null);
  assert.ok(query.regex instanceof RegExp);
  assert.ok(matchesSearch(query, h({ quote: "岛屿本身就是密室" })));
  assert.ok(!matchesSearch(query, h({ quote: "无关" })));
});

test("an invalid regex falls back to plain text without throwing", () => {
  const query = parseSearch("/(/");
  assert.ok(query.regexError);
  assert.equal(query.regex, null);
  assert.equal(typeof query.text, "string");
});

test("findMatches wraps plain terms and merges overlaps", () => {
  const query = parseSearch("ab bc");
  const ranges = findMatches("xx abc ab", query);
  // "ab" at 3, "bc" at 4 overlap; merged into 3..6
  assert.deepEqual(ranges, [{ start: 3, end: 6 }, { start: 7, end: 9 }]);
});

test("findMatches handles global regex ranges", () => {
  const query = parseSearch("/\\d+/");
  assert.deepEqual(findMatches("a1 b22 c", query), [{ start: 1, end: 2 }, { start: 4, end: 6 }]);
});

test("empty query matches everything and finds nothing", () => {
  const query = parseSearch("   ");
  assert.ok(matchesSearch(query, h({ quote: "anything" })));
  assert.deepEqual(findMatches("anything", query), []);
});