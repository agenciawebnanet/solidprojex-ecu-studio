import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fingerprint32 } from "../src/bin/reader.ts";
import { verifyChecksum } from "../src/ecu/checksum/index.ts";
import {
  demoCarChecksum,
  demoInjectionMap,
  demoMotoChecksum,
  demoMotoFuelMap,
} from "../src/ecu/drivers/demo.ts";
import { buildDemoBinary } from "../src/dev/demoBinary.ts";
import { decodeMap } from "../src/maps/decoder.ts";
import { RemapSession } from "../src/session/stateMachine.ts";
import type { ECUFile } from "../src/types.ts";
import { codeIs } from "./helpers/assert.ts";
import { makeTempDir, removeTempDir } from "./helpers/temp.ts";

const fixedNow = () => new Date("2026-01-01T00:00:00.000Z");

test("happy path: load -> identify -> edit -> validate -> save", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "demo.bin");
    const output = join(dir, "tuned.bin");
    const original = buildDemoBinary("car-a");
    await writeFile(source, original);

    const session = new RemapSession({ now: fixedNow });
    assert.equal(session.state, "IDLE");

    await session.load(source);
    assert.equal(session.state, "LOADED");

    const ecu = await session.identify();
    assert.equal(ecu.driverId, "demo-car-a");
    assert.equal(session.state, "IDENTIFIED");

    const table = session.editCell("injection", 0, 0, 99.9);
    assert.equal(table.dirty, true);
    assert.equal(session.state, "EDITED");

    const validation = await session.validateChecksum();
    assert.equal(validation.ok, true);
    if (validation.ok) {
      assert.equal(validation.corrected, true);
      assert.notEqual(validation.storedAfter, validation.storedBefore);
    }
    assert.equal(session.state, "VALIDATED");
    assert.equal(table.dirty, false);

    const report = await session.save(output);
    assert.equal(session.state, "SAVED");
    assert.equal(report.bytesWritten, original.length);
    const backupPath = report.backupPath;
    assert.ok(backupPath);
    assert.deepEqual(new Uint8Array(await readFile(backupPath)), original);

    const savedBytes = new Uint8Array(await readFile(output));
    assert.equal(verifyChecksum(savedBytes, demoCarChecksum).ok, true);

    const savedFile: ECUFile = {
      path: output,
      bytes: savedBytes,
      size: savedBytes.length,
      checksumOriginal: fingerprint32(savedBytes),
    };
    const savedTable = decodeMap(savedFile, demoInjectionMap);
    assert.ok(Math.abs(savedTable.data[0]![0]! - 99.9) < 1e-9);

    assert.deepEqual(
      session.logs.map((entry) => entry.step),
      ["LOAD", "IDENTIFY", "DECODE", "EDIT", "ENCODE", "VALIDATE", "SAVE"],
    );
    for (const entry of session.logs) {
      assert.equal(typeof entry.step, "string");
      assert.ok("ecuId" in entry);
      assert.ok("mapId" in entry);
      assert.equal(entry.timestamp, "2026-01-01T00:00:00.000Z");
    }
    assert.match(session.toJSONL(), /"step":"SAVE"/);
  } finally {
    await removeTempDir(dir);
  }
});

test("save before validateChecksum is rejected", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "demo.bin");
    const output = join(dir, "tuned.bin");
    await writeFile(source, buildDemoBinary("car-a"));

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    await session.identify();
    session.editCell("injection", 0, 0, 99.9);

    await assert.rejects(session.save(output), codeIs("INVALID_STATE"));
    assert.equal(session.state, "EDITED");
  } finally {
    await removeTempDir(dir);
  }
});

test("editing before identify is rejected", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "demo.bin");
    await writeFile(source, buildDemoBinary("car-a"));

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);

    assert.throws(
      () => session.editCell("injection", 0, 0, 90),
      codeIs("INVALID_STATE"),
    );
  } finally {
    await removeTempDir(dir);
  }
});

test("unknown binary falls back to RAW and is read-only", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "unknown.bin");
    await writeFile(source, new Uint8Array(256));

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    const ecu = await session.identify();

    assert.equal(ecu.driverId, null);
    assert.equal(session.state, "RAW");
    assert.deepEqual(session.listMaps(), []);
    assert.throws(
      () => session.getTable("injection"),
      codeIs("DRIVER_NOT_FOUND"),
    );
    assert.throws(
      () => session.editCell("injection", 0, 0, 1),
      codeIs("DRIVER_NOT_FOUND"),
    );
  } finally {
    await removeTempDir(dir);
  }
});

test("a driver without a checksum blocks validation and save", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "demo-b.bin");
    const output = join(dir, "tuned-b.bin");
    await writeFile(source, buildDemoBinary("car-b"));

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    await session.identify();
    session.editCell("boost", 0, 0, 1.1);

    const validation = await session.validateChecksum();
    assert.equal(validation.ok, false);
    if (!validation.ok) {
      assert.equal(validation.code, "UNSUPPORTED_CHECKSUM");
    }
    assert.equal(session.state, "ERROR");

    await assert.rejects(session.save(output), codeIs("INVALID_STATE"));
  } finally {
    await removeTempDir(dir);
  }
});

test("validation corrects a corrupted checksum before saving", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "corrupt.bin");
    const output = join(dir, "fixed.bin");
    const bytes = buildDemoBinary("car-a");
    bytes[0x300] = bytes[0x300]! ^ 0x01;
    await writeFile(source, bytes);

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    await session.identify();
    session.editCell("injection", 0, 0, 80);

    const validation = await session.validateChecksum();
    assert.equal(validation.ok, true);
    if (validation.ok) assert.equal(validation.corrected, true);

    await session.save(output);
    const saved = new Uint8Array(await readFile(output));
    assert.equal(verifyChecksum(saved, demoCarChecksum).ok, true);
  } finally {
    await removeTempDir(dir);
  }
});

test("in-place save writes a backup with the original bytes", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "demo.bin");
    const original = buildDemoBinary("car-a");
    await writeFile(source, original);

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    await session.identify();
    session.editCell("injection", 1, 1, 111.1);
    await session.validateChecksum();

    const report = await session.save();
    assert.equal(report.path, source);
    const backupPath = report.backupPath;
    assert.ok(backupPath);
    assert.deepEqual(new Uint8Array(await readFile(backupPath)), original);

    const rewritten = new Uint8Array(await readFile(source));
    assert.notDeepEqual(rewritten, original);
    assert.equal(verifyChecksum(rewritten, demoCarChecksum).ok, true);
  } finally {
    await removeTempDir(dir);
  }
});

test("motorcycle demo: edit a whole fuel table, validate and save", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "moto.bin");
    const output = join(dir, "moto-tuned.bin");
    await writeFile(source, buildDemoBinary("moto"));

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    const ecu = await session.identify();
    assert.equal(ecu.driverId, "demo-moto");

    const fuel = Array.from({ length: 6 }, () => Array<number>(6).fill(33.5));
    const table = session.editMap("fuel", fuel);
    assert.equal(table.dirty, true);
    assert.equal(session.state, "EDITED");

    const validation = await session.validateChecksum();
    assert.equal(validation.ok, true);
    const report = await session.save(output);
    assert.equal(report.checksum, validation.ok ? validation.expected : -1);

    const savedBytes = new Uint8Array(await readFile(output));
    assert.equal(verifyChecksum(savedBytes, demoMotoChecksum).ok, true);
    const savedFile: ECUFile = {
      path: output,
      bytes: savedBytes,
      size: savedBytes.length,
      checksumOriginal: fingerprint32(savedBytes),
    };
    const savedTable = decodeMap(savedFile, demoMotoFuelMap);
    assert.ok(Math.abs(savedTable.data[2]![2]! - 33.5) < 1e-9);
  } finally {
    await removeTempDir(dir);
  }
});

test("save re-verifies the checksum and refuses bytes corrupted after validation", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "demo.bin");
    const output = join(dir, "tuned.bin");
    await writeFile(source, buildDemoBinary("car-a"));

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    await session.identify();
    session.editCell("injection", 0, 0, 99.9);
    await session.validateChecksum();

    const file = session.file;
    assert.ok(file);
    file.bytes[0x300] = file.bytes[0x300]! ^ 0x01;

    await assert.rejects(session.save(output), codeIs("CHECKSUM_MISMATCH"));
    assert.equal(session.state, "ERROR");
  } finally {
    await removeTempDir(dir);
  }
});

test("editing an unknown map raises MAP_NOT_FOUND", async () => {
  const dir = await makeTempDir();
  try {
    const source = join(dir, "demo.bin");
    await writeFile(source, buildDemoBinary("car-a"));

    const session = new RemapSession({ now: fixedNow });
    await session.load(source);
    await session.identify();

    assert.throws(
      () => session.editCell("does-not-exist", 0, 0, 1),
      codeIs("MAP_NOT_FOUND"),
    );
  } finally {
    await removeTempDir(dir);
  }
});

test("load resets the session and clears decoded tables", async () => {
  const dir = await makeTempDir();
  try {
    const first = join(dir, "first.bin");
    const second = join(dir, "second.bin");
    await writeFile(first, buildDemoBinary("car-a"));
    await writeFile(second, buildDemoBinary("moto"));

    const session = new RemapSession({ now: fixedNow });
    await session.load(first);
    await session.identify();
    session.getTable("injection");

    await session.load(second);
    assert.equal(session.state, "LOADED");
    assert.equal(session.ecu, null);
    assert.equal(session.driver, null);
    assert.deepEqual(session.listMaps(), []);
    assert.throws(() => session.getTable("injection"), codeIs("INVALID_STATE"));
  } finally {
    await removeTempDir(dir);
  }
});
