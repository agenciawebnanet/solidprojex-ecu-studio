#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { hexDump } from "./bin/hex.ts";
import { load, readFileIfExists } from "./bin/reader.ts";
import { writeBinary } from "./bin/writer.ts";
import { buildDemoBinary, type DemoKind } from "./dev/demoBinary.ts";
import { verifyChecksum } from "./ecu/checksum/index.ts";
import { identify, matchDriver } from "./ecu/identity.ts";
import { EcuError, isEcuError } from "./errors.ts";
import { decodeMap } from "./maps/decoder.ts";
import { RemapSession } from "./session/stateMachine.ts";
import { renderSurfaceSvg } from "./ui/graph3d.ts";
import { renderTable } from "./ui/table.ts";

const HELP = `SolidProjex ECU Studio - offline ECU binary editor (no hardware, no network)

Usage:
  node src/cli.ts demo <out.bin> [--kind car-a|car-b|moto]
  node src/cli.ts inspect <file.bin> [--hex 64]
  node src/cli.ts dump <file.bin> <mapId> [--svg surface.svg]
  node src/cli.ts edit <file.bin> <out.bin> --map <id> --row <n> --col <n> --value <n> [--log run.jsonl]
  node src/cli.ts help

Examples:
  node src/cli.ts demo examples/demo-car.bin
  node src/cli.ts inspect examples/demo-car.bin
  node src/cli.ts dump examples/demo-car.bin injection --svg injection.svg
  node src/cli.ts edit examples/demo-car.bin examples/tuned.bin --map injection --row 0 --col 0 --value 99.9
`;

function fail(message: string): never {
  throw new EcuError("INVALID_VALUE", message);
}

function requirePositional(positionals: string[], index: number, name: string): string {
  const value = positionals[index];
  if (!value) fail(`Missing ${name}`);
  return value;
}

function numberOption(value: string | undefined, name: string): number {
  if (value === undefined) fail(`Missing --${name}`);
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) fail(`--${name} must be a finite number`);
  return parsed;
}

async function writeArtifact(path: string, content: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

async function runDemo(rest: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: rest,
    options: { kind: { type: "string", default: "car-a" } },
    allowPositionals: true,
  });
  const out = requirePositional(positionals, 0, "<out.bin>");
  const kind = values.kind;
  if (kind !== "car-a" && kind !== "car-b" && kind !== "moto") {
    fail(`Unknown demo kind: ${kind}`);
  }
  const bytes = buildDemoBinary(kind as DemoKind);
  const existing = await readFileIfExists(out);
  await mkdir(dirname(out), { recursive: true });
  const report = await writeBinary(out, bytes, existing ? { backupOf: existing } : {});
  console.log(
    `Created ${report.path} (${bytes.length} bytes, ${kind})${report.backupPath ? `, backup: ${report.backupPath}` : ""}`,
  );
}

async function runInspect(rest: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: rest,
    options: { hex: { type: "string", default: "64" } },
    allowPositionals: true,
  });
  const path = requirePositional(positionals, 0, "<file.bin>");
  const file = await load(path);
  const driver = matchDriver(file);
  const ecu = await identify(file);

  console.log(`File:        ${file.path}`);
  console.log(`Size:        ${file.size} bytes`);
  console.log(`Fingerprint: 0x${file.checksumOriginal.toString(16).padStart(8, "0")}`);
  console.log(
    `ECU:         ${ecu.manufacturer} ${ecu.model} | HW ${ecu.hw} | SW ${ecu.sw}`,
  );
  console.log(`Driver:      ${ecu.driverId ?? "RAW (read-only)"}`);

  if (driver) {
    console.log("Maps:");
    for (const map of driver.maps) {
      console.log(
        `  ${map.id.padEnd(12)} ${map.name.padEnd(12)} ${map.rows}x${map.cols} ${map.dtype} @ 0x${map.address
          .toString(16)
          .padStart(4, "0")}`,
      );
    }
    if (driver.checksum) {
      const check = verifyChecksum(file.bytes, driver.checksum);
      console.log(
        `Checksum:    ${check.ok ? "OK" : "MISMATCH"} expected=0x${check.expected.toString(16)} stored=0x${check.stored.toString(16)}`,
      );
    } else {
      console.log("Checksum:    driver has no algorithm (save blocked)");
    }
  } else {
    console.log("Mode:        RAW (read-only, no edits allowed)");
  }

  const requested = Number(values.hex);
  const length = Number.isFinite(requested)
    ? Math.min(file.bytes.length, Math.max(0, Math.trunc(requested)))
    : 64;
  console.log("");
  console.log(hexDump(file.bytes, { length }));
}

async function runDump(rest: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: rest,
    options: { svg: { type: "string" } },
    allowPositionals: true,
  });
  const path = requirePositional(positionals, 0, "<file.bin>");
  const mapId = requirePositional(positionals, 1, "<mapId>");
  const file = await load(path);
  const driver = matchDriver(file);
  if (!driver) {
    throw new EcuError("DRIVER_NOT_FOUND", "No driver matches this binary (RAW mode)", {
      path,
    });
  }
  const def = driver.maps.find((map) => map.id === mapId);
  if (!def) {
    throw new EcuError("MAP_NOT_FOUND", `Map not found: ${mapId}`, { mapId });
  }

  const table = decodeMap(file, def);
  console.log(renderTable(table));

  if (values.svg) {
    await writeArtifact(values.svg, renderSurfaceSvg(table));
    console.log("");
    console.log(`SVG: ${values.svg}`);
  }
}

async function runEdit(rest: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: rest,
    options: {
      map: { type: "string" },
      row: { type: "string" },
      col: { type: "string" },
      value: { type: "string" },
      log: { type: "string" },
    },
    allowPositionals: true,
  });

  const path = requirePositional(positionals, 0, "<file.bin>");
  const out = requirePositional(positionals, 1, "<out.bin>");
  const mapId = values.map;
  if (!mapId) fail("Missing --map <id>");
  const row = numberOption(values.row, "row");
  const col = numberOption(values.col, "col");
  const value = numberOption(values.value, "value");

  const session = new RemapSession();
  await session.load(path);
  await session.identify();
  if (!session.driver) {
    throw new EcuError("DRIVER_NOT_FOUND", "No driver matches this binary (RAW mode)", {
      path,
    });
  }

  session.editCell(mapId, row, col, value);
  const validation = await session.validateChecksum();

  if (!validation.ok) {
    if (values.log) await writeArtifact(values.log, `${session.toJSONL()}\n`);
    console.error(`Validation failed: ${validation.code} - ${validation.message}`);
    process.exitCode = 2;
    return;
  }

  const report = await session.save(out);
  if (values.log) await writeArtifact(values.log, `${session.toJSONL()}\n`);

  console.log(`Saved:     ${report.path}`);
  console.log(`Backup:    ${report.backupPath ?? "none"}`);
  console.log(
    `Checksum:  0x${report.checksum.toString(16)} (corrected=${validation.corrected})`,
  );
  if (values.log) console.log(`Log:       ${values.log}`);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(HELP);
    return;
  }

  switch (command) {
    case "demo":
      await runDemo(rest);
      return;
    case "inspect":
      await runInspect(rest);
      return;
    case "dump":
      await runDump(rest);
      return;
    case "edit":
      await runEdit(rest);
      return;
    default:
      fail(`Unknown command: ${command}`);
  }
}

main().catch((error: unknown) => {
  if (isEcuError(error)) {
    console.error(`ERROR ${error.code}: ${error.message}`);
    if (Object.keys(error.details).length > 0) {
      console.error(JSON.stringify(error.details));
    }
  } else {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
  }
  process.exitCode = 1;
});
