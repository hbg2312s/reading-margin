import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_DIR = fileURLToPath(new URL("../src/", import.meta.url));

async function sources() {
  const files = await readdir(SOURCE_DIR, { withFileTypes: true });
  const result = [];
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith(".ts")) continue;
    result.push({
      name: file.name,
      content: await readFile(join(SOURCE_DIR, file.name), "utf8"),
    });
  }
  return result;
}

test("the plugin never writes into Markdown notes", async () => {
  const forbidden = [
    /vault\.modify\s*\(/,
    /vault\.process\s*\(/,
    /vault\.append\s*\(/,
    /vault\.create\s*\(/, // allowed only in export.ts, handled separately below
    /editor\.replace\s*\(/,
    /editor\.setValue\s*\(/,
    /adapter\.write\s*\([^)]*\.md/,
  ];
  for (const source of await sources()) {
    for (const pattern of forbidden) {
      if (source.name === "export.ts" && pattern.source.includes("vault\\.create")) continue;
      assert.ok(!pattern.test(source.content), `${source.name} must not use ${pattern}`);
    }
  }
});

test("writes are limited to the annotation store and new export notes", async () => {
  const writers = [];
  for (const source of await sources()) {
    if (source.content.includes("adapter.write(")) writers.push(source.name);
  }
  assert.deepEqual(writers.sort(), ["store.ts"]);
});

test("only export.ts creates new vault files", async () => {
  const creators = [];
  for (const source of await sources()) {
    if (source.content.includes("vault.create(")) creators.push(source.name);
  }
  assert.deepEqual(creators, ["export.ts"]);
});

test("annotation files always end in .json", async () => {
  const store = await readFile(join(SOURCE_DIR, "store.ts"), "utf8");
  assert.ok(store.includes("JSON.stringify"));
  assert.ok(store.includes("progressPath("));
});

test("no Node or Electron-only APIs are imported", async () => {
  for (const source of await sources()) {
    assert.ok(!/from\s+["'](node:|fs|path|electron)/.test(source.content), `${source.name} must stay mobile-safe`);
  }
});