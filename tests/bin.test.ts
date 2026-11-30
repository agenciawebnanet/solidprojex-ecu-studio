import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { bytesToHex, hexDump } from "../src/bin/hex.ts";
import { fingerprint32, isUnchanged, load, readBinary } from "../src/bin/reader.ts";
import { writeBinary } from "../src/bin/writer.ts";
import { buildDemoBinary } from "../src/dev/demoBinary.ts";
import { codeIs } from "./helpers/assert.ts";
import { memoryDemo } from "./helpers/fixture.ts";
import { makeTempDir, removeTempDir } from "./helpers/temp.ts";

test("load rejects an empty file with EMPTY_FILE", async () => {
  const dir = await makeTempDir();
  try {
    const path = join(dir, "empty.bin");
    await writeFile(path, new Uint8Array(0));
    await assert.rejects(load(path), codeIs("EMPTY_FILE"));
  } finally {
    await removeTempDir(dir);
  }
});

test("load rejects a missing file with FILE_NOT_FOUND", async () => {
  const dir = await makeTempDir();
  try {
    await assert.rejects(
      readBinary(join(dir, "missing.bin")),
      codeIs("FILE_NOT_FOUND"),
    );
  } finally {
    await removeTempDir(dir);
  }
});

test("load returns bytes, size and a deterministic fingerprint", async () => {
  const dir = await makeTempDir();
  try {
    const path = join(dir, "demo.bin");
    const bytes = buildDemoBinary("car-a");
    await writeFile(path, bytes);

    const file = await load(path);
    assert.equal(file.size, bytes.length);
    assert.deepEqual(file.bytes, bytes);
    assert.equal(file.checksumOriginal, fingerprint32(bytes));
    assert.notEqual(file.checksumOriginal, fingerprint32(bytes.slice(1)));
  } finally {
    await removeTempDir(dir);
  }
});

test("fingerprint32 matches FNV-1a known vectors", () => {
  assert.equal(fingerprint32(new Uint8Array()), 0x811c9dc5);
  assert.equal(fingerprint32(new TextEncoder().encode("a")), 0xe40c292c);
});

test("writeBinary writes the target and preserves the previous bytes in a backup", async () => {
  const dir = await makeTempDir();
  try {
    const target = join(dir, "ecu.bin");
    await writeFile(target, new Uint8Array([1, 2, 3]));

    const report = await writeBinary(target, new Uint8Array([9, 8, 7, 6]), {
      backupOf: new Uint8Array([1, 2, 3]),
    });

    assert.equal(report.bytesWritten, 4);
    assert.deepEqual(new Uint8Array(await readFile(target)), new Uint8Array([9, 8, 7, 6]));
    const backupPath = report.backupPath;
    assert.ok(backupPath);
    assert.deepEqual(
      new Uint8Array(await readFile(backupPath)),
      new Uint8Array([1, 2, 3]),
    );
  } finally {
    await removeTempDir(dir);
  }
});

test("isUnchanged detects byte edits against the load-time fingerprint", () => {
  const file = memoryDemo("car-a");
  assert.equal(isUnchanged(file), true);
  file.bytes[0x300] = file.bytes[0x300]! ^ 0x01;
  assert.equal(isUnchanged(file), false);
});

test("hexDump formats address, hex bytes and ASCII", () => {
  const dump = hexDump(new Uint8Array([0x41, 0x42, 0x00, 0x7f]), { width: 4 });
  assert.equal(dump, "00000000  41 42 00 7f  |AB..|");
  assert.equal(bytesToHex(new Uint8Array([0, 15, 255])), "000fff");
  assert.equal(hexDump(new Uint8Array(0)), "");
});

test("hexDump supports offsets and partial final lines", () => {
  const bytes = new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd, 0xee]);
  const dump = hexDump(bytes, { offset: 2, length: 3, width: 4 });
  assert.equal(dump, "00000002  cc dd ee     |...|");
});
