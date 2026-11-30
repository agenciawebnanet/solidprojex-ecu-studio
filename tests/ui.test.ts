import assert from "node:assert/strict";
import { test } from "node:test";
import {
  demoInjectionMap,
  demoMotoRevLimitMap,
} from "../src/ecu/drivers/demo.ts";
import { decodeMap } from "../src/maps/decoder.ts";
import { renderSurfaceSvg } from "../src/ui/graph3d.ts";
import { renderTable } from "../src/ui/table.ts";
import { memoryDemo } from "./helpers/fixture.ts";

test("renderTable prints the map title, axes and scaled cells", () => {
  const file = memoryDemo("car-a");
  const table = decodeMap(file, demoInjectionMap);
  const text = renderTable(table);

  assert.match(text, /Injection \(8x8, u16 @ 0x0100\)/);
  assert.match(text, /80\.0/);
  assert.match(text, /125\.5/);
  assert.match(text, /RPM \(rpm\)/);
  assert.match(text, /Load \(%\)/);
  assert.match(text, /scale=0\.1 offset=0/);
});

test("renderTable marks a dirty table", () => {
  const file = memoryDemo("car-a");
  const table = decodeMap(file, demoInjectionMap);
  table.dirty = true;
  assert.match(renderTable(table), /dirty/);
});

test("renderSurfaceSvg produces one polygon per grid cell", () => {
  const file = memoryDemo("car-a");
  const table = decodeMap(file, demoInjectionMap);
  const svg = renderSurfaceSvg(table);

  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.endsWith("</svg>"));
  assert.match(svg, /Injection surface/);
  assert.equal((svg.match(/<polygon /g) ?? []).length, 7 * 7);
  assert.match(svg, /min=80\.00/);
  assert.match(svg, /max=125\.50/);
});

test("renderSurfaceSvg handles a 1x1 map without polygons", () => {
  const file = memoryDemo("moto");
  const table = decodeMap(file, demoMotoRevLimitMap);
  const svg = renderSurfaceSvg(table);

  assert.match(svg, /Rev Limit surface/);
  assert.equal((svg.match(/<polygon /g) ?? []).length, 0);
});
