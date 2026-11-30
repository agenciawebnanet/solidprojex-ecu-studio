import assert from "node:assert/strict";
import { test } from "node:test";
import {
  demoBoostMap,
  demoIgnitionMap,
  demoInjectionMap,
  demoMotoFuelMap,
} from "../src/ecu/drivers/demo.ts";
import { decodeMap } from "../src/maps/decoder.ts";
import { setCell, replaceTableData } from "../src/maps/edit.ts";
import { encodeMap } from "../src/maps/encoder.ts";
import type { DType, MapDef } from "../src/maps/types.ts";
import { codeIs } from "./helpers/assert.ts";
import { memoryDemo } from "./helpers/fixture.ts";

test("decodeMap decodes scaled values for u16, i16 and u8", () => {
  const file = memoryDemo("car-a");

  const injection = decodeMap(file, demoInjectionMap);
  assert.equal(injection.data.length, 8);
  assert.equal(injection.data[0]!.length, 8);
  assert.equal(injection.data[0]![0], 80);
  assert.equal(injection.data[1]![1], 86.5);
  assert.equal(injection.dirty, false);

  const ignition = decodeMap(file, demoIgnitionMap);
  assert.equal(ignition.data[0]![0], -5);
  assert.equal(ignition.data[7]![7], 5.5);

  const boost = decodeMap(file, demoBoostMap);
  assert.equal(boost.data[0]![0], 1);
  assert.ok(Math.abs(boost.data[5]![5]! - 1.4) < 1e-9);
});

test("decodeMap + encodeMap without changes keeps the bytes identical", () => {
  const file = memoryDemo("car-a");
  const original = file.bytes.slice();

  for (const def of [demoInjectionMap, demoIgnitionMap, demoBoostMap]) {
    const table = decodeMap(file, def);
    encodeMap(file, table);
    assert.equal(table.dirty, false);
  }

  assert.deepEqual(file.bytes, original);
});

test("editing a cell marks the table dirty and encodes the new value", () => {
  const file = memoryDemo("car-a");
  const table = decodeMap(file, demoInjectionMap);
  const before = file.bytes.slice();

  setCell(table, 0, 0, 99.9);
  assert.equal(table.dirty, true);
  assert.deepEqual(file.bytes, before, "bytes change only on encode");

  encodeMap(file, table);
  assert.equal(table.dirty, false);
  const reread = decodeMap(file, demoInjectionMap);
  assert.ok(Math.abs(reread.data[0]![0]! - 99.9) < 1e-9);
});

test("replaceTableData replaces the whole table and marks it dirty", () => {
  const file = memoryDemo("moto");
  const table = decodeMap(file, demoMotoFuelMap);
  const data = table.data.map((row) => row.map(() => 1.25));

  replaceTableData(table, data);
  assert.equal(table.dirty, true);
  assert.deepEqual(table.data, data);
});

test("editing outside the table bounds raises MAP_OUT_OF_BOUNDS", () => {
  const file = memoryDemo("car-a");
  const table = decodeMap(file, demoInjectionMap);

  assert.throws(() => setCell(table, 8, 0, 1), codeIs("MAP_OUT_OF_BOUNDS"));
  assert.throws(() => setCell(table, 0, 8, 1), codeIs("MAP_OUT_OF_BOUNDS"));
  assert.throws(() => setCell(table, -1, 0, 1), codeIs("MAP_OUT_OF_BOUNDS"));
  assert.throws(() => setCell(table, 0, -1, 1), codeIs("MAP_OUT_OF_BOUNDS"));
  assert.throws(() => setCell(table, 0, 0, Number.NaN), codeIs("INVALID_VALUE"));
});

test("a map definition outside the binary raises MAP_OUT_OF_BOUNDS", () => {
  const file = memoryDemo("car-a");
  const def: MapDef = {
    ...demoInjectionMap,
    id: "too-large",
    address: file.size - 4,
  };
  assert.throws(() => decodeMap(file, def), codeIs("MAP_OUT_OF_BOUNDS"));
});

test("an unsupported dtype raises UNSUPPORTED_DTYPE", () => {
  const file = memoryDemo("car-a");
  const def = {
    ...demoInjectionMap,
    dtype: "f32" as unknown as DType,
  };
  assert.throws(() => decodeMap(file, def), codeIs("UNSUPPORTED_DTYPE"));
});

test("encoding a value outside the dtype range raises VALUE_OUT_OF_RANGE", () => {
  const file = memoryDemo("car-a");
  const table = decodeMap(file, demoInjectionMap);
  setCell(table, 0, 0, 100_000);
  assert.throws(() => encodeMap(file, table), codeIs("VALUE_OUT_OF_RANGE"));
});
