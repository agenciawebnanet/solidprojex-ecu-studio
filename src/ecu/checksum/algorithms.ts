import { EcuError } from "../../errors.ts";

export type ChecksumAlgorithm = "sum8" | "sum16" | "sum32" | "crc32";

export type ChecksumExclusion = {
  offset: number;
  length: number;
};

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function isExcluded(index: number, exclude: ChecksumExclusion | undefined): boolean {
  if (!exclude) return false;
  return index >= exclude.offset && index < exclude.offset + exclude.length;
}

function accumulate(
  bytes: Uint8Array,
  start: number,
  end: number,
  exclude: ChecksumExclusion | undefined,
  visit: (byte: number) => void,
): void {
  for (let index = start; index < end; index += 1) {
    if (isExcluded(index, exclude)) continue;
    visit(bytes[index]!);
  }
}

export function crc32(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
  exclude?: ChecksumExclusion,
): number {
  let crc = 0xffffffff;
  accumulate(bytes, start, end, exclude, (byte) => {
    crc = (CRC32_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)) >>> 0;
  });
  return (crc ^ 0xffffffff) >>> 0;
}

export function checksumBytes(
  bytes: Uint8Array,
  algorithm: ChecksumAlgorithm,
  start: number,
  end: number,
  exclude?: ChecksumExclusion,
): number {
  switch (algorithm) {
    case "sum8": {
      let sum = 0;
      accumulate(bytes, start, end, exclude, (byte) => {
        sum += byte;
      });
      return sum & 0xff;
    }
    case "sum16": {
      let sum = 0;
      accumulate(bytes, start, end, exclude, (byte) => {
        sum += byte;
      });
      return sum & 0xffff;
    }
    case "sum32": {
      let sum = 0;
      accumulate(bytes, start, end, exclude, (byte) => {
        sum = (sum + byte) >>> 0;
      });
      return sum >>> 0;
    }
    case "crc32":
      return crc32(bytes, start, end, exclude);
    default:
      throw new EcuError("UNSUPPORTED_CHECKSUM", `Unsupported checksum algorithm: ${String(algorithm)}`, {
        algorithm,
      });
  }
}
