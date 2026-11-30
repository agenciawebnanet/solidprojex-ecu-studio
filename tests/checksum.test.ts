import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyChecksum,
  computeChecksum,
  crc32,
  readStoredChecksum,
  verifyChecksum,
  type ChecksumSpec,
} from "../src/ecu/checksum/index.ts";
import { demoCarChecksum } from "../src/ecu/drivers/demo.ts";
import { buildDemoBinary } from "../src/dev/demoBinary.ts";
import { codeIs } from "./helpers/assert.ts";

test("crc32 matches the standard 123456789 vector", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("the demo binary starts with a valid driver checksum", () => {
  const bytes = buildDemoBinary("car-a");
  const verification = verifyChecksum(bytes, demoCarChecksum);
  assert.equal(verification.ok, true);
  assert.equal(verification.expected, verification.stored);
});

test("changing a map byte invalidates the checksum and applyChecksum fixes it", () => {
  const bytes = buildDemoBinary("car-a");
  bytes[0x100] = bytes[0x100]! ^ 0x01;

  const broken = verifyChecksum(bytes, demoCarChecksum);
  assert.equal(broken.ok, false);

  const application = applyChecksum(bytes, demoCarChecksum);
  const fixed = verifyChecksum(bytes, demoCarChecksum);
  assert.equal(application.expected, fixed.expected);
  assert.equal(fixed.ok, true);
});

test("the stored checksum field is excluded from its own computation", () => {
  const bytes = buildDemoBinary("car-a");
  const expected = computeChecksum(bytes, demoCarChecksum);
  const stored = readStoredChecksum(bytes, demoCarChecksum);

  bytes[demoCarChecksum.offset] = bytes[demoCarChecksum.offset]! ^ 0xff;
  bytes[demoCarChecksum.offset + 1] = bytes[demoCarChecksum.offset + 1]! ^ 0xff;

  assert.equal(computeChecksum(bytes, demoCarChecksum), expected);
  assert.notEqual(readStoredChecksum(bytes, demoCarChecksum), stored);
  assert.equal(verifyChecksum(bytes, demoCarChecksum).ok, false);
});

test("a checksum spec whose width does not match the algorithm is rejected", () => {
  const bytes = buildDemoBinary("car-a");
  const invalid: ChecksumSpec = { ...demoCarChecksum, width: 4 };
  assert.throws(() => computeChecksum(bytes, invalid), codeIs("UNSUPPORTED_CHECKSUM"));
});

test("a checksum region beyond the binary is rejected", () => {
  const bytes = buildDemoBinary("car-a");
  const invalid: ChecksumSpec = { ...demoCarChecksum, end: bytes.length + 1 };
  assert.throws(() => verifyChecksum(bytes, invalid), codeIs("UNSUPPORTED_CHECKSUM"));
});
