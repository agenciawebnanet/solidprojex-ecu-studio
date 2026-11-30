import { fingerprint32 } from "../../src/bin/reader.ts";
import { buildDemoBinary, type DemoKind } from "../../src/dev/demoBinary.ts";
import type { ECUFile } from "../../src/types.ts";

export function memoryDemo(kind: DemoKind = "car-a"): ECUFile {
  const bytes = buildDemoBinary(kind);
  return {
    path: `memory://${kind}`,
    bytes,
    size: bytes.length,
    checksumOriginal: fingerprint32(bytes),
  };
}
