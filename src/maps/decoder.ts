import { EcuError } from "../errors.ts";
import type { ECUFile } from "../types.ts";
import {
  DTYPE_SIZE,
  type DType,
  type Endian,
  type MapDef,
  type MapTable,
} from "./types.ts";

export function sizeOf(dtype: DType): number {
  const size = DTYPE_SIZE[dtype];
  if (size === undefined) {
    throw new EcuError("UNSUPPORTED_DTYPE", `Unsupported dtype: ${String(dtype)}`, {
      dtype,
    });
  }
  return size;
}

export function mapByteLength(def: MapDef): number {
  return def.rows * def.cols * sizeOf(def.dtype);
}

export function validateMapDef(def: MapDef): void {
  if (!def || typeof def !== "object") {
    throw new EcuError("INVALID_MAP_DEFINITION", "Missing map definition");
  }
  if (
    !Number.isInteger(def.rows) ||
    def.rows <= 0 ||
    !Number.isInteger(def.cols) ||
    def.cols <= 0
  ) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Invalid map dimensions ${String(def.rows)}x${String(def.cols)}`,
      { mapId: def.id, rows: def.rows, cols: def.cols },
    );
  }
  if (!Number.isInteger(def.address) || def.address < 0) {
    throw new EcuError("MAP_OUT_OF_BOUNDS", `Invalid map address: ${String(def.address)}`, {
      mapId: def.id,
      address: def.address,
    });
  }
  if (!Number.isFinite(def.scale) || def.scale === 0) {
    throw new EcuError("INVALID_MAP_DEFINITION", `Invalid scale for ${def.id}`, {
      mapId: def.id,
      scale: def.scale,
    });
  }
  if (!Number.isFinite(def.offset)) {
    throw new EcuError("INVALID_MAP_DEFINITION", `Invalid offset for ${def.id}`, {
      mapId: def.id,
      offset: def.offset,
    });
  }
  sizeOf(def.dtype);
}

export function assertMapBounds(file: ECUFile, def: MapDef): void {
  validateMapDef(def);
  const end = def.address + mapByteLength(def);
  if (end > file.bytes.length) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Map ${def.id} ends at 0x${end.toString(16)} beyond file size 0x${file.bytes.length.toString(16)}`,
      {
        mapId: def.id,
        address: def.address,
        end,
        fileSize: file.bytes.length,
      },
    );
  }
}

export function readValue(
  bytes: Uint8Array,
  address: number,
  dtype: DType,
  endian: Endian = "be",
): number {
  const size = sizeOf(dtype);
  if (!Number.isInteger(address) || address < 0 || address + size > bytes.length) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Read at 0x${address.toString(16)} (${dtype}) is outside the binary`,
      { address, dtype, size: bytes.length },
    );
  }

  switch (dtype) {
    case "u8":
      return bytes[address]!;
    case "u16": {
      const high = bytes[endian === "be" ? address : address + 1]!;
      const low = bytes[endian === "be" ? address + 1 : address]!;
      return (high << 8) | low;
    }
    case "i16": {
      const raw = readValue(bytes, address, "u16", endian);
      return raw >= 0x8000 ? raw - 0x10000 : raw;
    }
    default:
      throw new EcuError("UNSUPPORTED_DTYPE", `Unsupported dtype: ${String(dtype)}`, {
        dtype,
      });
  }
}

export function decodeMap(file: ECUFile, def: MapDef): MapTable {
  assertMapBounds(file, def);
  const endian = def.endian ?? "be";
  const data: number[][] = [];

  for (let row = 0; row < def.rows; row += 1) {
    const values: number[] = [];
    for (let col = 0; col < def.cols; col += 1) {
      const address = def.address + (row * def.cols + col) * sizeOf(def.dtype);
      const raw = readValue(file.bytes, address, def.dtype, endian);
      values.push(raw * def.scale + def.offset);
    }
    data.push(values);
  }

  return { def, data, dirty: false };
}
