import { applyChecksum } from "../ecu/checksum/index.ts";
import {
  DEMO_CAR_SIZE,
  DEMO_CHECKSUM_OFFSET,
  DEMO_MAGIC_CAR_A,
  DEMO_MAGIC_CAR_B,
  DEMO_MAGIC_MOTO,
  DEMO_MOTO_SIZE,
  demoCarChecksum,
  demoMotoChecksum,
} from "../ecu/drivers/demo.ts";

export type DemoKind = "car-a" | "car-b" | "moto";

function writeAscii(bytes: Uint8Array, offset: number, text: string): void {
  for (let index = 0; index < text.length; index += 1) {
    bytes[offset + index] = text.charCodeAt(index);
  }
}

function writeU16Be(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 8) & 0xff;
  bytes[offset + 1] = value & 0xff;
}

function writeI16Be(bytes: Uint8Array, offset: number, value: number): void {
  writeU16Be(bytes, offset, value & 0xffff);
}

function buildCar(kind: "car-a" | "car-b"): Uint8Array {
  const bytes = new Uint8Array(DEMO_CAR_SIZE);
  writeAscii(bytes, 0, kind === "car-a" ? DEMO_MAGIC_CAR_A : DEMO_MAGIC_CAR_B);
  writeU16Be(bytes, 0x08, 1);
  writeU16Be(bytes, 0x0a, 0x40);

  // Injection: 8x8 u16, raw 800..1255.
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const raw = 800 + row * 40 + col * 25;
      writeU16Be(bytes, 0x100 + (row * 8 + col) * 2, raw);
    }
  }

  // Ignition: 8x8 i16, raw -50..55 (includes negative values).
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const raw = -50 + row * 10 + col * 5;
      writeI16Be(bytes, 0x180 + (row * 8 + col) * 2, raw);
    }
  }

  // Boost: 6x6 u8, raw 100..140.
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      bytes[0x200 + row * 6 + col] = 100 + row * 5 + col * 3;
    }
  }

  if (kind === "car-a") {
    applyChecksum(bytes, demoCarChecksum);
  } else {
    writeU16Be(bytes, DEMO_CHECKSUM_OFFSET, 0xffff);
  }
  return bytes;
}

function buildMoto(): Uint8Array {
  const bytes = new Uint8Array(DEMO_MOTO_SIZE);
  writeAscii(bytes, 0, DEMO_MAGIC_MOTO);
  writeU16Be(bytes, 0x08, 1);
  writeU16Be(bytes, 0x0a, 0x40);

  // Fuel: 6x6 u8, raw 40..70.
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      bytes[0x100 + row * 6 + col] = 40 + row * 4 + col * 2;
    }
  }

  // Ignition: 6x6 u16, raw 150..210.
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      writeU16Be(bytes, 0x140 + (row * 6 + col) * 2, 150 + row * 8 + col * 4);
    }
  }

  // Rev limit: 1x1 u16.
  writeU16Be(bytes, 0x200, 12000);
  applyChecksum(bytes, demoMotoChecksum);
  return bytes;
}

export function buildDemoBinary(kind: DemoKind = "car-a"): Uint8Array {
  if (kind === "moto") return buildMoto();
  return buildCar(kind);
}
