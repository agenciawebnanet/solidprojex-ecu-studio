import { EcuError } from "../errors.ts";
import type { MapTable } from "./types.ts";

export function setCell(
  table: MapTable,
  row: number,
  col: number,
  value: number,
): MapTable {
  const { def } = table;

  if (!Number.isInteger(row) || row < 0 || row >= def.rows) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Row ${row} is outside 0..${def.rows - 1} for ${def.id}`,
      { mapId: def.id, row, rows: def.rows },
    );
  }
  if (!Number.isInteger(col) || col < 0 || col >= def.cols) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Column ${col} is outside 0..${def.cols - 1} for ${def.id}`,
      { mapId: def.id, col, cols: def.cols },
    );
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new EcuError("INVALID_VALUE", `Invalid value for ${def.id}[${row}][${col}]`, {
      mapId: def.id,
      row,
      col,
      value,
    });
  }

  const values = table.data[row];
  if (!values) {
    throw new EcuError("MAP_OUT_OF_BOUNDS", `Missing row ${row} for ${def.id}`, {
      mapId: def.id,
      row,
    });
  }

  values[col] = value;
  table.dirty = true;
  return table;
}

export function replaceTableData(table: MapTable, data: number[][]): MapTable {
  const { def } = table;

  if (!Array.isArray(data) || data.length !== def.rows) {
    throw new EcuError(
      "MAP_OUT_OF_BOUNDS",
      `Replacement has ${data?.length ?? 0} rows, expected ${def.rows}`,
      { mapId: def.id, rows: data?.length ?? 0, expected: def.rows },
    );
  }

  const copy: number[][] = [];
  for (let row = 0; row < def.rows; row += 1) {
    const values = data[row];
    if (!Array.isArray(values) || values.length !== def.cols) {
      throw new EcuError(
        "MAP_OUT_OF_BOUNDS",
        `Replacement row ${row} has ${values?.length ?? 0} columns, expected ${def.cols}`,
        { mapId: def.id, row, cols: values?.length ?? 0, expected: def.cols },
      );
    }

    const rowCopy: number[] = [];
    for (let col = 0; col < def.cols; col += 1) {
      const value = values[col];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new EcuError(
          "INVALID_VALUE",
          `Invalid replacement value at ${def.id}[${row}][${col}]`,
          { mapId: def.id, row, col, value },
        );
      }
      rowCopy.push(value);
    }
    copy.push(rowCopy);
  }

  table.data = copy;
  table.dirty = true;
  return table;
}
