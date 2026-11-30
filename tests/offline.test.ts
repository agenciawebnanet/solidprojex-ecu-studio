import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SOURCE_DIR = fileURLToPath(new URL("../src", import.meta.url));

test("src has no network, hardware or process-spawning imports", async () => {
  const entries = await readdir(SOURCE_DIR, { recursive: true });
  const files = entries.filter((entry) => entry.endsWith(".ts"));
  assert.ok(files.length > 0, "expected TypeScript sources");

  const forbidden =
    /from\s+["']node:(?:http|https|net|tls|dgram|dns|child_process|worker_threads)["']|\bfetch\s*\(/;
  for (const file of files) {
    const content = await readFile(join(SOURCE_DIR, file), "utf8");
    assert.doesNotMatch(content, forbidden, `${file} must stay offline`);
  }
});
