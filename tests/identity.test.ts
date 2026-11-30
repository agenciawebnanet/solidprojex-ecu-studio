import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SIGNATURE_LENGTH,
  extractSignature,
  identify,
  matchDriver,
} from "../src/ecu/identity.ts";
import { memoryDemo } from "./helpers/fixture.ts";

test("identify returns the demo car driver and metadata", async () => {
  const file = memoryDemo("car-a");
  const ecu = await identify(file);

  assert.equal(ecu.driverId, "demo-car-a");
  assert.equal(ecu.manufacturer, "DemoMotors");
  assert.equal(ecu.model, "DM-8");
  assert.equal(ecu.hw, "DEMO-HW-01");
  assert.equal(ecu.sw, "DEMO-SW-1.0");
});

test("identify returns the demo motorcycle driver", async () => {
  const ecu = await identify(memoryDemo("moto"));
  assert.equal(ecu.driverId, "demo-moto");
  assert.equal(ecu.manufacturer, "DemoMoto");
});

test("identify of an unknown binary returns driverId null (RAW mode)", async () => {
  const file = memoryDemo("car-a");
  file.bytes.fill(0);
  const ecu = await identify(file);

  assert.equal(ecu.driverId, null);
  assert.equal(ecu.manufacturer, "unknown");
  assert.equal(matchDriver(file), null);
});

test("a driver may exist without a checksum algorithm", async () => {
  const file = memoryDemo("car-b");
  const driver = matchDriver(file);

  assert.equal(driver?.id, "demo-car-b");
  assert.equal(driver?.checksum, undefined);
});

test("extractSignature caps the signature at 64 bytes", () => {
  const bytes = new Uint8Array(256).fill(0x11);
  const signature = extractSignature(bytes);
  assert.equal(signature.length, SIGNATURE_LENGTH);
  assert.deepEqual(signature, bytes.slice(0, SIGNATURE_LENGTH));
  assert.equal(extractSignature(new Uint8Array(8)).length, 8);
});
