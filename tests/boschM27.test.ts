import assert from "node:assert/strict";
import { test } from "node:test";
import { computeChecksum, verifyChecksum } from "../src/ecu/checksum/index.ts";
import {
  M27_CHECKSUM_OFFSET,
  hasM27Marker,
  m27Checksum,
  m27Maps,
} from "../src/ecu/drivers/bosch-m27.ts";
import { matchDriver } from "../src/ecu/identity.ts";
import { WebSession } from "../src/web/session.ts";
import type { ECUFile } from "../src/types.ts";
import { buildM27Binary, memoryM27 } from "./helpers/m27.ts";
import { codeIs } from "./helpers/assert.ts";

function asFile(bytes: Uint8Array, name = "m27.bin"): ECUFile {
  return {
    path: name,
    bytes,
    size: bytes.length,
    checksumOriginal: 0,
  };
}

function readU16Be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

test("identifies the M2.7 image by its marker deep in the code area", () => {
  const bytes = buildM27Binary();
  assert.equal(hasM27Marker(bytes), true);
  assert.equal(hasM27Marker(new Uint8Array(0x8000)), false);
  assert.equal(matchDriver(memoryM27())?.id, "bosch-m27-fiat-punto-gt");
  assert.equal(
    matchDriver(memoryM27({ markerOffset: 0x3ea7 }))?.id,
    "bosch-m27-fiat-punto-gt",
  );
});

test("M2.7 identification requires the full 32 KiB image, not a header signature", () => {
  const truncated = buildM27Binary().slice(0, 0x7fff);
  assert.equal(matchDriver(asFile(truncated)), null);

  const headerOnly = new Uint8Array(0x8000).fill(0xff);
  for (let index = 0; index < "0000000M2.7".length; index += 1) {
    headerOnly[index] = "0000000M2.7".charCodeAt(index);
  }
  assert.equal(matchDriver(asFile(headerOnly)), null);
});

test("exposes the 12 XDF maps with their addresses and dimensions", () => {
  const expected = [
    ["ignition-idle", 0x6969, 8, 2],
    ["ignition-wot", 0x6994, 16, 7],
    ["ignition-pt", 0x6a28, 16, 16],
    ["coil-dwell", 0x6f6d, 12, 7],
    ["fuel-idle", 0x6b4c, 8, 4],
    ["fuel-wot", 0x6b93, 16, 7],
    ["fuel-pt", 0x6c27, 16, 16],
    ["temp-enrichment", 0x688e, 6, 1],
    ["idle-neutral", 0x7014, 5, 6],
    ["idle-gear", 0x7041, 5, 6],
    ["unknown-6871", 0x6871, 5, 1],
    ["boost-possible", 0x71b9, 6, 6],
  ] as const;

  assert.equal(m27Maps.length, expected.length);
  for (const [id, address, rows, cols] of expected) {
    const map = m27Maps.find((candidate) => candidate.id === id);
    if (!map) {
      assert.fail(`missing map ${id}`);
    }
    assert.equal(map.address, address);
    assert.equal(map.rows, rows);
    assert.equal(map.cols, cols);
    assert.equal(map.dtype, "u8");
    assert.equal(map.scale, 1);
    assert.equal(map.offset, 0);
  }
});

test("checksum covers 0x0000..0x7EE4 and is stored big-endian at 0x7EE5", () => {
  const bytes = buildM27Binary();
  const expected = computeChecksum(bytes, m27Checksum);

  assert.equal(m27Checksum.algorithm, "sum16");
  assert.equal(m27Checksum.offset, M27_CHECKSUM_OFFSET);
  assert.equal(m27Checksum.end, M27_CHECKSUM_OFFSET);
  assert.equal(readU16Be(bytes, M27_CHECKSUM_OFFSET), expected);
  assert.equal(verifyChecksum(bytes, m27Checksum).ok, true);
});

test("web session opens the real M2.7 layout, edits a map and repairs a blank checksum", () => {
  const original = buildM27Binary({ blankChecksum: true });
  const session = new WebSession();
  session.loadBytes("punto-gt.bin", original);
  const ecu = session.identify();

  assert.equal(ecu.driverId, "bosch-m27-fiat-punto-gt");
  assert.equal(ecu.manufacturer, "Fiat");
  assert.equal(session.state, "IDENTIFIED");
  assert.equal(session.listMaps().length, 12);

  const before = session.checksumStatus();
  assert.equal(before.available, true);
  assert.equal(before.available && before.ok, false);
  assert.equal(before.available && before.stored, 0xffff);

  const table = session.getTable("ignition-wot");
  assert.equal(table.data.length, 16);
  assert.equal(table.data[0]!.length, 7);
  assert.equal(table.data[2]![3], original[0x6994 + 2 * 7 + 3]);

  session.editCell("ignition-wot", 2, 3, 200);
  assert.equal(session.state, "EDITED");

  const validation = session.validateChecksum();
  assert.equal(validation.ok, true);
  assert.equal(validation.ok && validation.corrected, true);
  assert.equal(session.state, "VALIDATED");
  assert.equal(session.hasDirtyTables(), false);

  const bundle = session.prepareSave();
  const expected = computeChecksum(bundle.bytes, m27Checksum);
  assert.equal(session.state, "SAVED");
  assert.equal(bundle.bytes[0x6994 + 2 * 7 + 3], 200);
  assert.equal(readU16Be(bundle.bytes, M27_CHECKSUM_OFFSET), expected);
  assert.equal(verifyChecksum(bundle.bytes, m27Checksum).ok, true);
  assert.deepEqual(bundle.backupBytes, original);
  assert.equal(readU16Be(bundle.backupBytes, M27_CHECKSUM_OFFSET), 0xffff);
});

test("a saved M2.7 tune reopens with the edited value and a valid checksum", () => {
  const session = new WebSession();
  session.loadBytes("punto-gt.bin", buildM27Binary({ blankChecksum: true }));
  session.identify();
  session.editCell("fuel-wot", 4, 6, 180);
  assert.equal(session.validateChecksum().ok, true);
  const bundle = session.prepareSave();

  const reopened = new WebSession();
  reopened.loadBytes("tuned.bin", bundle.bytes);
  assert.equal(reopened.identify().driverId, "bosch-m27-fiat-punto-gt");
  assert.equal(reopened.getTable("fuel-wot").data[4]![6], 180);
  const status = reopened.checksumStatus();
  assert.equal(status.available && status.ok, true);
});

test("M2.7 save stays blocked before validation", () => {
  const session = new WebSession();
  session.loadBytes("punto-gt.bin", buildM27Binary({ blankChecksum: true }));
  session.identify();
  session.editCell("ignition-idle", 0, 0, 10);
  assert.throws(() => session.prepareSave(), codeIs("INVALID_STATE"));
});

test("editing outside the M2.7 map bounds is rejected", () => {
  const session = new WebSession();
  session.loadBytes("punto-gt.bin", buildM27Binary());
  session.identify();
  assert.throws(
    () => session.editCell("ignition-wot", 16, 0, 10),
    codeIs("MAP_OUT_OF_BOUNDS"),
  );
});
