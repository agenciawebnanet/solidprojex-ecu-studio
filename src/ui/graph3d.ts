import type { MapTable } from "../maps/types.ts";

export type SurfaceOptions = {
  width?: number;
  height?: number;
  padding?: number;
  title?: string;
  /** SVG background fill. Defaults to the light theme used by the CLI. */
  background?: string;
  /** Title and axis text color. */
  foreground?: string;
  /** Footer text color. */
  muted?: string;
  /** Polygon outline color. */
  stroke?: string;
};

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renders a deterministic isometric wireframe/surface preview as standalone SVG.
 * No canvas, WebGL or external dependency is required.
 */
export function renderSurfaceSvg(
  table: MapTable,
  options: SurfaceOptions = {},
): string {
  const width = options.width ?? 720;
  const height = options.height ?? 480;
  const padding = options.padding ?? 48;
  const def = table.def;
  const rows = def.rows;
  const cols = def.cols;

  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const value = table.data[row]?.[col] ?? 0;
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 0;
  }
  const span = max - min || 1;

  const plotWidth = width - padding * 2;
  const plotHeight = height - padding * 2;
  const zHeight = plotHeight * 0.32;
  const isoHeight = (plotHeight - zHeight) / 2;
  const isoWidth = plotWidth / 2;
  const originX = width / 2;
  const originY = padding + zHeight;

  const project = (gridX: number, gridY: number, z: number) => ({
    x: originX + (gridX - gridY) * isoWidth,
    y: originY + (gridX + gridY) * isoHeight - z * zHeight,
  });

  const point = (row: number, col: number) => {
    const gridX = cols > 1 ? col / (cols - 1) : 0;
    const gridY = rows > 1 ? row / (rows - 1) : 0;
    const value = table.data[row]?.[col] ?? min;
    const z = (value - min) / span;
    return { ...project(gridX, gridY, z), z, value };
  };

  const quads: Array<{ depth: number; points: string; color: string }> = [];
  for (let row = 0; row < rows - 1; row += 1) {
    for (let col = 0; col < cols - 1; col += 1) {
      const a = point(row, col);
      const b = point(row, col + 1);
      const c = point(row + 1, col + 1);
      const d = point(row + 1, col);
      const averageZ = (a.z + b.z + c.z + d.z) / 4;
      const hue = Math.round(240 - 240 * averageZ);
      quads.push({
        depth: row + col,
        points: [a, b, c, d]
          .map((entry) => `${entry.x.toFixed(1)},${entry.y.toFixed(1)}`)
          .join(" "),
        color: `hsl(${hue}, 75%, 55%)`,
      });
    }
  }
  quads.sort((left, right) => left.depth - right.depth);

  const title = options.title ?? `${def.name} surface`;
  const background = options.background ?? "#f8fafc";
  const foreground = options.foreground ?? "#0f172a";
  const muted = options.muted ?? "#334155";
  const stroke = options.stroke ?? "#1f2937";
  const polygons = quads.map(
    (quad) =>
      `  <polygon points="${quad.points}" fill="${quad.color}" fill-opacity="0.95" stroke="${stroke}" stroke-width="0.6"/>`,
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    `  <rect width="${width}" height="${height}" fill="${background}"/>`,
    `  <text x="${padding}" y="28" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="${foreground}">${escapeXml(title)}</text>`,
    ...polygons,
    `  <text x="${padding}" y="${height - 18}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12" fill="${muted}">X: ${escapeXml(def.axisX.name)}  Y: ${escapeXml(def.axisY.name)}  min=${min.toFixed(2)}  max=${max.toFixed(2)}</text>`,
    `</svg>`,
  ].join("\n");
}
