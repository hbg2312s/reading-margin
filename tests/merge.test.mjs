import test from "node:test";
import assert from "node:assert/strict";

const { mergeSnapshots } = await import("./.build/merge.mjs");

function h(id, updatedAt, extra = {}) {
  return {
    id,
    color: extra.color || "red",
    note: extra.note || "",
    tags: extra.tags,
    pinned: extra.pinned,
    createdAt: updatedAt,
    updatedAt,
    anchor: { quote: extra.quote || `q-${id}`, prefix: "", suffix: "", heading: [], offset: extra.offset || 0 },
  };
}

const ids = (result) => result.highlights.map((item) => item.id).sort();
const find = (result, id) => result.highlights.find((item) => item.id === id);

test("unchanged snapshots merge to themselves", () => {
  const snap = { highlights: [h("a", 1), h("b", 2)] };
  const result = mergeSnapshots(snap, snap, snap);
  assert.deepEqual(ids(result), ["a", "b"]);
  assert.equal(result.conflicts.length, 0);
});

test("a highlight added on one side is kept", () => {
  assert.deepEqual(ids(mergeSnapshots({ highlights: [] }, { highlights: [h("a", 1)] }, { highlights: [] })), ["a"]);
  assert.deepEqual(ids(mergeSnapshots({ highlights: [] }, { highlights: [] }, { highlights: [h("b", 1)] })), ["b"]);
});

test("additions on both sides are both kept", () => {
  const result = mergeSnapshots({ highlights: [] }, { highlights: [h("a", 1)] }, { highlights: [h("b", 1)] });
  assert.deepEqual(ids(result), ["a", "b"]);
  assert.equal(result.conflicts.length, 0);
});

test("an edit against an unchanged side wins without conflict", () => {
  const base = { highlights: [h("a", 1)] };
  const localEdit = mergeSnapshots(base, { highlights: [h("a", 2, { note: "本地" })] }, base);
  assert.equal(find(localEdit, "a").note, "本地");
  assert.equal(localEdit.conflicts.length, 0);
  const remoteEdit = mergeSnapshots(base, base, { highlights: [h("a", 3, { note: "远端" })] });
  assert.equal(find(remoteEdit, "a").note, "远端");
  assert.equal(remoteEdit.conflicts.length, 0);
});

test("both sides editing the same id is a conflict resolved by the later timestamp", () => {
  const base = { highlights: [h("a", 1)] };
  const local = { highlights: [h("a", 2, { note: "本地" })] };
  const remote = { highlights: [h("a", 3, { note: "远端" })] };
  const result = mergeSnapshots(base, local, remote);
  assert.equal(find(result, "a").note, "远端");
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].id, "a");
  assert.equal(result.conflicts[0].chosen, "remote");
});

test("a deletion on one side propagates as a tombstone", () => {
  const base = { highlights: [h("a", 1)] };
  const localDeleted = { highlights: [], tombstones: { a: 5 } };
  const result = mergeSnapshots(base, localDeleted, base);
  assert.deepEqual(ids(result), []);
  assert.equal(result.tombstones.a, 5);
  assert.equal(result.conflicts.length, 0);

  const remoteDeleted = mergeSnapshots(base, base, localDeleted);
  assert.deepEqual(ids(remoteDeleted), []);
  assert.equal(remoteDeleted.tombstones.a, 5);
});

test("editing one side against a deleting side is a conflict", () => {
  const base = { highlights: [h("a", 1)] };
  const local = { highlights: [h("a", 2, { note: "本地" })] };
  const remote = { highlights: [], tombstones: { a: 3 } };
  const result = mergeSnapshots(base, local, remote);
  // remote deletion is newer (3 > 2) so it wins, but a conflict is recorded.
  assert.deepEqual(ids(result), []);
  assert.equal(result.tombstones.a, 3);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].chosen, "remote");

  const newerEdit = mergeSnapshots(base, { highlights: [h("a", 4, { note: "本地" })] }, remote);
  assert.equal(find(newerEdit, "a").note, "本地");
  assert.equal(newerEdit.conflicts.length, 1);
});

test("deleting then re-adding on the same side keeps the highlight", () => {
  const base = { highlights: [h("a", 1)] };
  const local = { highlights: [h("a", 5, { note: "回来了" })], tombstones: { a: 3 } };
  const result = mergeSnapshots(base, local, base);
  assert.equal(find(result, "a").note, "回来了");
  assert.equal(result.tombstones.a, undefined);
});

test("a side with no opinion never drops a highlight the base still had", () => {
  const base = { highlights: [h("a", 1)] };
  // Remote snapshot simply lacks the id and carries no tombstone.
  const result = mergeSnapshots(base, base, { highlights: [] });
  assert.deepEqual(ids(result), ["a"]);
});

test("on a tie a present copy beats a deletion", () => {
  const base = { highlights: [h("a", 1)] };
  const local = { highlights: [], tombstones: { a: 2 } };
  const remote = { highlights: [h("a", 2, { note: "保留" })] };
  const result = mergeSnapshots(base, local, remote);
  assert.equal(find(result, "a").note, "保留");
  assert.equal(result.conflicts.length, 1);
});

test("an already-tombstoned id stays deleted", () => {
  const snap = { highlights: [], tombstones: { a: 5 } };
  const result = mergeSnapshots(snap, snap, snap);
  assert.deepEqual(ids(result), []);
  assert.equal(result.tombstones.a, 5);
});
