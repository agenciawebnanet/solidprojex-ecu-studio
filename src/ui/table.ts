import type { MapTable } from "../maps/types.ts";

export type TableRenderOptions = {
  precision?: number;
};

function decimalsFor(scale: number): number {
  if (!Number.isFinite(scale) || scale === 0) return 2;
  const decimals = Math.ceil(-Math.log10(Math.abs(scale)));
  return Math.min(6, Math.max(0, decimals));
}

function formatAxis(value: number | undefined): string {
  if (value === undefined) return "";
  return Number.isInteger(value) ? String(value) : String(value);
}

export function renderTable(
  table: MapTable,
  options: TableRenderOptions = {},
): string {
  const { def } = table;
  const precision = options.precision ?? decimalsFor(def.scale);
  const formatValue = (value: number) => value.toFixed(precision);

  const rowLabels = Array.from({ length: def.rows }, (_, row) =>
    formatAxis(def.axisY.values?.[row]) || String(row),
  );
  const colLabels = Array.from({ length: def.cols }, (_, col) =>
    formatAxis(def.axisX.values?.[col]) || String(col),
  );
  const cells = Array.from({ length: def.rows }, (_, row) =>
    Array.from({ length: def.cols }, (_, col) =>
      formatValue(table.data[row]?.[col] ?? 0),
    ),
  );

  const rowWidth = Math.max(4, ...rowLabels.map((label) => label.length));
  const colWidths = colLabels.map((label, col) =>
    Math.max(label.length, ...cells.map((row) => row[col]!.length)),
  );

  const title = `${def.name} (${def.rows}x${def.cols}, ${def.dtype} @ 0x${def.address
    .toString(16)
    .padStart(4, "0")}${table.dirty ? ", dirty" : ""})`;
  const header = `${"".padEnd(rowWidth)} | ${colLabels
    .map((label, col) => label.padStart(colWidths[col]!))
    .join(" | ")}`;
  const separator = `${"-".repeat(rowWidth)}-+-${colWidths
    .map((width) => "-".repeat(width))
    .join("-+-")}`;
  const body = rowLabels.map(
    (label, row) =>
      `${label.padStart(rowWidth)} | ${cells[row]!
        .map((value, col) => value.padStart(colWidths[col]!))
        .join(" | ")}`,
  );

  const axisInfo = `X: ${def.axisX.name}${
    def.axisX.unit ? ` (${def.axisX.unit})` : ""
  }  Y: ${def.axisY.name}${def.axisY.unit ? ` (${def.axisY.unit})` : ""}  scale=${def.scale} offset=${def.offset}`;

  return [title, header, separator, ...body, "", axisInfo].join("\n");
}
