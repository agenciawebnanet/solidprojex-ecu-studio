import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyChecksum } from "../src/ecu/checksum/index.ts";
import { demoCarChecksum } from "../src/ecu/drivers/demo.ts";
import { buildDemoBinary } from "../src/dev/demoBinary.ts";
import { WebSession } from "../src/web/session.ts";
import { codeIs } from "./helpers/assert.ts";

test("web session rejects an empty binary", () => {
  const session = new WebSession();
  assert.throws(() => session.loadBytes("empty.bin", new Uint8Array(0)), codeIs("EMPTY_FILE"));
  assert.equal(session.state, "ERROR");
});

test("web session loads, identifies and reports a valid checksum", () => {
  const session = new WebSession();
  session.loadBytes("demo-car.bin", buildDemoBinary("car-a"));
  assert.equal(session.state, "LOADED");

  const ecu = session.identify();
  assert.equal(ecu.driverId, "demo-car-a");
  assert.equal(session.state, "IDENTIFIED");

  const status = session.checksumStatus();
  assert.equal(status.available, true);
  assert.equal(status.available && status.ok, true);
  assert.equal(session.listMaps().length, 3);
});

test("web session edits, validates and returns bytes plus a backup", () => {
  const session = new WebSession();
  const original = buildDemoBinary("car-a");
  session.loadBytes("demo-car.bin", original);
  session.identify();

  const table = session.editCell("injection", 0, 0, 99.9);
  assert.equal(table.dirty, true);
  assert.equal(session.state, "EDITED");

  const validation = session.validateChecksum();
  assert.equal(validation.ok, true);
  assert.equal(session.state, "VALIDATED");
  assert.equal(session.hasDirtyTables(), false);

  const bundle = session.prepareSave();
  assert.equal(session.state, "SAVED");
  assert.equal(bundle.bytes.length, original.length);
  assert.deepEqual(bundle.backupBytes, original);
  assert.equal(verifyChecksum(bundle.bytes, demoCarChecksum).ok, true);

  session.reopen();
  assert.equal(session.state, "EDITED");
});

test("web session keeps unknown binaries read-only", () => {
  const session = new WebSession();
  session.loadBytes("unknown.bin", new Uint8Array([1, 2, 3, 4]));
  const ecu = session.identify();
  assert.equal(ecu.driverId, null);
  assert.equal(session.state, "RAW");
  assert.throws(() => session.getTable("injection"), codeIs("DRIVER_NOT_FOUND"));
  assert.throws(() => session.editCell("injection", 0, 0, 1), codeIs("DRIVER_NOT_FOUND"));
});

test("web session blocks save before validation", () => {
  const session = new WebSession();
  session.loadBytes("demo-car.bin", buildDemoBinary("car-a"));
  session.identify();
  session.editCell("injection", 0, 0, 99.9);
  assert.throws(() => session.prepareSave(), codeIs("INVALID_STATE"));
});

test("web session blocks a driver without a checksum algorithm", () => {
  const session = new WebSession();
  session.loadBytes("demo-car-b.bin", buildDemoBinary("car-b"));
  session.identify();
  session.editCell("injection", 0, 0, 99.9);

  const validation = session.validateChecksum();
  assert.equal(validation.ok, false);
  assert.equal(validation.ok === false && validation.code, "UNSUPPORTED_CHECKSUM");
  assert.equal(session.state, "ERROR");
  assert.throws(() => session.prepareSave(), codeIs("INVALID_STATE"));
});

test("web session resetTable restores the original map and marks it dirty", () => {
  const session = new WebSession();
  session.loadBytes("demo-moto.bin", buildDemoBinary("moto"));
  session.identify();

  const original = session.snapshot("fuel");
  session.editCell("fuel", 0, 0, 12.5);
  assert.notEqual(session.getTable("fuel").data[0]![0], original[0]![0]);

  const restored = session.resetTable("fuel");
  assert.equal(restored.data[0]![0], original[0]![0]);
  assert.equal(restored.dirty, true);
  assert.equal(session.state, "EDITED");
});
