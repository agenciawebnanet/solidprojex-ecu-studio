import { EcuError } from "../../errors.ts";
import type { Endian } from "../../maps/types.ts";
import {
  checksumBytes,
  type ChecksumAlgorithm,
  type ChecksumExclusion,
} from "./algorithms.ts";

export type ChecksumSpec = {
  algorithm: ChecksumAlgorithm;
  /** Byte offset of the stored checksum. */
  offset: number;
  width: 1 | 2 | 4;
  endian: Endian;
  /** Start of the covered region (inclusive). */
  start: number;
  /** End of the covered region (exclusive). */
  end: number;
};

export type ChecksumVerification = {
  ok: boolean;
  expected: number;
  stored: number;
};

export type ChecksumApplication = {
  previous: number;
  expected: number;
};

const ALGORITHM_WIDTH: Readonly<Record<ChecksumAlgorithm, 1 | 2 | 4>> = {
  sum8: 1,
  sum16: 2,
  sum32: 4,
  crc32: 4,
};

function assertSpec(spec: ChecksumSpec, size: number): void {
  if (!spec || typeof spec !== "object") {
    throw new EcuError("UNSUPPORTED_CHECKSUM", "Missing checksum specification");
  }
  if (ALGORITHM_WIDTH[spec.algorithm] === undefined) {
    throw new EcuError("UNSUPPORTED_CHECKSUM", `Unsupported checksum algorithm: ${String(spec.algorithm)}`, {
      algorithm: spec.algorithm,
    });
  }
  if (ALGORITHM_WIDTH[spec.algorithm] !== spec.width) {
    throw new EcuError(
      "UNSUPPORTED_CHECKSUM",
      `Algorithm ${spec.algorithm} requires width ${ALGORITHM_WIDTH[spec.algorithm]}, got ${spec.width}`,
      { algorithm: spec.algorithm, width: spec.width },
    );
  }
  if (!Number.isInteger(spec.offset) || spec.offset < 0 || spec.offset + spec.width > size) {
    throw new EcuError("UNSUPPORTED_CHECKSUM", "Checksum field is outside the binary", {
      offset: spec.offset,
      width: spec.width,
      size,
    });
  }
  if (
    !Number.isInteger(spec.start) ||
    !Number.isInteger(spec.end) ||
    spec.start < 0 ||
    spec.end > size ||
    spec.start >= spec.end
  ) {
    throw new EcuError("UNSUPPORTED_CHECKSUM", "Invalid checksum coverage region", {
      start: spec.start,
      end: spec.end,
      size,
    });
  }
  if (spec.endian !== "be" && spec.endian !== "le") {
    throw new EcuError("UNSUPPORTED_CHECKSUM", `Unsupported endianness: ${String(spec.endian)}`, {
      endian: spec.endian,
    });
  }
}

export function computeChecksum(bytes: Uint8Array, spec: ChecksumSpec): number {
  assertSpec(spec, bytes.length);
  const exclusion: ChecksumExclusion = { offset: spec.offset, length: spec.width };
  return checksumBytes(bytes, spec.algorithm, spec.start, spec.end, exclusion);
}

export function readStoredChecksum(bytes: Uint8Array, spec: ChecksumSpec): number {
  assertSpec(spec, bytes.length);
  let value = 0;
  if (spec.endian === "be") {
    for (let index = 0; index < spec.width; index += 1) {
      value = value * 256 + bytes[spec.offset + index]!;
    }
  } else {
    for (let index = spec.width - 1; index >= 0; index -= 1) {
      value = value * 256 + bytes[spec.offset + index]!;
    }
  }
  return value >>> 0;
}

export function writeStoredChecksum(bytes: Uint8Array, spec: ChecksumSpec, value: number): void {
  assertSpec(spec, bytes.length);
  const normalized =
    spec.width === 4 ? value >>> 0 : value & ((1 << (spec.width * 8)) - 1);

  if (spec.endian === "be") {
    for (let index = 0; index < spec.width; index += 1) {
      const shift = 8 * (spec.width - 1 - index);
      bytes[spec.offset + index] = (normalized >>> shift) & 0xff;
    }
  } else {
    for (let index = 0; index < spec.width; index += 1) {
      bytes[spec.offset + index] = (normalized >>> (8 * index)) & 0xff;
    }
  }
}

export function verifyChecksum(bytes: Uint8Array, spec: ChecksumSpec): ChecksumVerification {
  const expected = computeChecksum(bytes, spec);
  const stored = readStoredChecksum(bytes, spec);
  return { ok: expected === stored, expected, stored };
}

/**
 * Recalculates the driver checksum and writes it into the binary.
 * Returns the previous stored value and the newly written value.
 */
export function applyChecksum(bytes: Uint8Array, spec: ChecksumSpec): ChecksumApplication {
  const previous = readStoredChecksum(bytes, spec);
  const expected = computeChecksum(bytes, spec);
  writeStoredChecksum(bytes, spec, expected);
  return { previous, expected };
}

export { checksumBytes, crc32 } from "./algorithms.ts";
export type { ChecksumAlgorithm, ChecksumExclusion } from "./algorithms.ts";
