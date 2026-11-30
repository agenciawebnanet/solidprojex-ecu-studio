import { EcuError } from "../errors.ts";
import type { ECUFile } from "../types.ts";
import { assertMapBounds, sizeOf } from "./decoder.ts";
import type { DType, Endian, MapTable } from "./types.ts";

function dtypeRange(dtype: DType): { min: number; max: number } {
  switch (dtype) {
    case "u8":
      return { min: 0, max: 0xff };
    case "u16":
      return { min: 0, max: 0xffff };
    case "i16":
      return { min: -0x8000, max: 0x7fff };
    default:
      throw new EcuError("UNSUPPORTED_DTYPE", `Unsupported dtype: ${String(dtype)}`, {
        dtype,
      });
  }
}

export function writeValue(
  bytes: Uint8Array,
  address: number,
  value: number,
  dtype: DType,
  endian: Endian = "be",
): void {
  const size = sizeOf(dtype);
  if (!Number.isInteger(address) || address < 0 || address + size > bytes.length) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Write at 0x${address.toString(16)} (${dtype}) is outside the binary`,
      { address, dtype, size: bytes.length },
    );
  }
  if (!Number.isInteger(value)) {
    throw new EcuError("INVALID_VALUE", `Value must be an integer for ${dtype}`, {
      value,
      dtype,
    });
  }

  const range = dtypeRange(dtype);
  if (value < range.min || value > range.max) {
    throw new EcuError(
      "VALUE_OUT_OF_RANGE",
      `Value ${value} is outside the ${dtype} range`,
      { value, dtype, min: range.min, max: range.max },
    );
  }

  if (dtype === "u8") {
    bytes[address] = value & 0xff;
    return;
  }

  const encoded = value & 0xffff;
  if (endian === "be") {
    bytes[address] = (encoded >>> 8) & 0xff;
    bytes[address + 1] = encoded & 0xff;
  } else {
    bytes[address] = encoded & 0xff;
    bytes[address + 1] = (encoded >>> 8) & 0xff;
  }
}

export function encodeMap(file: ECUFile, table: MapTable): ECUFile {
  const def = table.def;
  assertMapBounds(file, def);

  if (!Array.isArray(table.data) || table.data.length !== def.rows) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Table ${def.id} has ${table.data.length} rows, expected ${def.rows}`,
      { mapId: def.id, rows: table.data.length, expected: def.rows },
    );
  }

  const endian = def.endian ?? "be";
  const size = sizeOf(def.dtype);

  for (let row = 0; row < def.rows; row += 1) {
    const values = table.data[row];
    if (!Array.isArray(values) || values.length !== def.cols) {
      throw new EcuError(
        "MAP_OUT_OF_BOUNDS",
        `Table ${def.id} row ${row} has ${values?.length ?? 0} columns, expected ${def.cols}`,
        { mapId: def.id, row, cols: values?.length ?? 0, expected: def.cols },
      );
    }

    for (let col = 0; col < def.cols; col += 1) {
      const value = values[col];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new EcuError("INVALID_VALUE", `Invalid cell value at ${def.id}[${row}][${col}]`, {
          mapId: def.id,
          row,
          col,
          value,
        });
      }

      const raw = Math.round((value - def.offset) / def.scale);
      const address = def.address + (row * def.cols + col) * size;
      writeValue(file.bytes, address, raw, def.dtype, endian);
    }
  }

  table.dirty = false;
  return file;
}
