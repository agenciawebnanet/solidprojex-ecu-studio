import { fingerprint32 } from "../../src/bin/fingerprint.ts";
import { applyChecksum } from "../../src/ecu/checksum/index.ts";
import {
  M27_CHECKSUM_OFFSET,
  M27_FILE_SIZE,
  M27_MARKER,
  m27Checksum,
  m27Maps,
} from "../../src/ecu/drivers/bosch-m27.ts";
import type { ECUFile } from "../../src/types.ts";

function writeAscii(bytes: Uint8Array, offset: number, text: string): void {
  for (let index = 0; index < text.length; index += 1) {
    bytes[offset + index] = text.charCodeAt(index);
  }
}

export type M27FixtureOptions = {
  blankChecksum?: boolean;
  markerOffset?: number;
};

/**
 * Deterministic 32 KiB M2.7 image. It is synthetic: it only contains the
 * marker, plausible map values and the checksum field needed by the tests.
 * The real user dump is never committed.
 */
export function buildM27Binary(options: M27FixtureOptions = {}): Uint8Array {
  const bytes = new Uint8Array(M27_FILE_SIZE).fill(0xff);

  // Non-trivial low code area so the checksum exercise is meaningful.
  for (let index = 0; index < 0x200; index += 1) {
    bytes[index] = (index * 7 + 0x30) & 0xff;
  }

  writeAscii(bytes, options.markerOffset ?? 0x3ea4, M27_MARKER);

  for (const map of m27Maps) {
    const length = map.rows * map.cols;
    for (let index = 0; index < length; index += 1) {
      bytes[map.address + index] = (index * 3 + map.address * 5) & 0xff;
    }
  }

  if (options.blankChecksum) {
    bytes[M27_CHECKSUM_OFFSET] = 0xff;
    bytes[M27_CHECKSUM_OFFSET + 1] = 0xff;
  } else {
    applyChecksum(bytes, m27Checksum);
  }
  return bytes;
}

export function memoryM27(options: M27FixtureOptions = {}): ECUFile {
  const bytes = buildM27Binary(options);
  return {
    path: `memory://m27-${options.blankChecksum ? "blank" : "valid"}.bin`,
    bytes,
    size: bytes.length,
    checksumOriginal: fingerprint32(bytes),
  };
}
