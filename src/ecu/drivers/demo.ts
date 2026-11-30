import type { MapDef } from "../../maps/types.ts";
import type { ChecksumSpec } from "../checksum/index.ts";
import type { Driver } from "../driver.ts";

/**
 * Synthetic demo format. It is intentionally simple and does NOT represent
 * any real OEM ECU. Real drivers require verified dumps and map addresses.
 *
 * Header (both variants):
 *   0x00  8  magic ("DEMO-A01", "DEMO-B01" or "DEMO-M01")
 *   0x08  2  format version (big-endian)
 *   0x0a  2  header size (big-endian)
 *   0x1c  2  stored checksum (big-endian, sum16 over the file excluding these 2 bytes)
 */
export const DEMO_CAR_SIZE = 0x400;
export const DEMO_MOTO_SIZE = 0x300;
export const DEMO_MAGIC_CAR_A = "DEMO-A01";
export const DEMO_MAGIC_CAR_B = "DEMO-B01";
export const DEMO_MAGIC_MOTO = "DEMO-M01";
export const DEMO_CHECKSUM_OFFSET = 0x1c;

const RPM_8 = [800, 1200, 1600, 2000, 2400, 2800, 3200, 3600] as const;
const LOAD_8 = [10, 20, 30, 40, 50, 60, 70, 80] as const;
const RPM_6 = [2000, 4000, 6000, 8000, 10000, 12000] as const;
const TPS_6 = [0, 20, 40, 60, 80, 100] as const;

export const demoInjectionMap: MapDef = {
  id: "injection",
  name: "Injection",
  address: 0x100,
  rows: 8,
  cols: 8,
  dtype: "u16",
  scale: 0.1,
  offset: 0,
  endian: "be",
  axisX: { name: "RPM", unit: "rpm", values: RPM_8 },
  axisY: { name: "Load", unit: "%", values: LOAD_8 },
};

export const demoIgnitionMap: MapDef = {
  id: "ignition",
  name: "Ignition",
  address: 0x180,
  rows: 8,
  cols: 8,
  dtype: "i16",
  scale: 0.1,
  offset: 0,
  endian: "be",
  axisX: { name: "RPM", unit: "rpm", values: RPM_8 },
  axisY: { name: "Load", unit: "%", values: LOAD_8 },
};

export const demoBoostMap: MapDef = {
  id: "boost",
  name: "Boost",
  address: 0x200,
  rows: 6,
  cols: 6,
  dtype: "u8",
  scale: 0.01,
  offset: 0,
  endian: "be",
  axisX: { name: "RPM", unit: "rpm", values: RPM_6 },
  axisY: { name: "TPS", unit: "%", values: TPS_6 },
};

export const demoMotoFuelMap: MapDef = {
  id: "fuel",
  name: "Fuel",
  address: 0x100,
  rows: 6,
  cols: 6,
  dtype: "u8",
  scale: 0.5,
  offset: 0,
  endian: "be",
  axisX: { name: "RPM", unit: "rpm", values: RPM_6 },
  axisY: { name: "TPS", unit: "%", values: TPS_6 },
};

export const demoMotoIgnitionMap: MapDef = {
  id: "ignition",
  name: "Ignition",
  address: 0x140,
  rows: 6,
  cols: 6,
  dtype: "u16",
  scale: 0.1,
  offset: 0,
  endian: "be",
  axisX: { name: "RPM", unit: "rpm", values: RPM_6 },
  axisY: { name: "TPS", unit: "%", values: TPS_6 },
};

export const demoMotoRevLimitMap: MapDef = {
  id: "rev-limit",
  name: "Rev Limit",
  address: 0x200,
  rows: 1,
  cols: 1,
  dtype: "u16",
  scale: 1,
  offset: 0,
  endian: "be",
  axisX: { name: "RPM", unit: "rpm", values: [12000] },
  axisY: { name: "Limit", unit: "", values: [1] },
};

export const demoCarChecksum: ChecksumSpec = {
  algorithm: "sum16",
  offset: DEMO_CHECKSUM_OFFSET,
  width: 2,
  endian: "be",
  start: 0,
  end: DEMO_CAR_SIZE,
};

export const demoMotoChecksum: ChecksumSpec = {
  algorithm: "sum16",
  offset: DEMO_CHECKSUM_OFFSET,
  width: 2,
  endian: "be",
  start: 0,
  end: DEMO_MOTO_SIZE,
};

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

export const demoDriverCarA: Driver = {
  id: "demo-car-a",
  ecu: {
    manufacturer: "DemoMotors",
    model: "DM-8",
    hw: "DEMO-HW-01",
    sw: "DEMO-SW-1.0",
  },
  matches(signature) {
    return asciiAt(signature, 0, DEMO_MAGIC_CAR_A);
  },
  maps: [demoInjectionMap, demoIgnitionMap, demoBoostMap],
  checksum: demoCarChecksum,
};

export const demoDriverCarB: Driver = {
  id: "demo-car-b",
  ecu: {
    manufacturer: "DemoMotors",
    model: "DM-8",
    hw: "DEMO-HW-02",
    sw: "DEMO-SW-2.0",
  },
  matches(signature) {
    return asciiAt(signature, 0, DEMO_MAGIC_CAR_B);
  },
  maps: [demoInjectionMap, demoIgnitionMap, demoBoostMap],
  // Deliberately no checksum: exercises UNSUPPORTED_CHECKSUM and blocked save.
};

export const demoDriverMoto: Driver = {
  id: "demo-moto",
  ecu: {
    manufacturer: "DemoMoto",
    model: "DM-600",
    hw: "DEMO-MHW-01",
    sw: "DEMO-MSW-1.0",
  },
  matches(signature) {
    return asciiAt(signature, 0, DEMO_MAGIC_MOTO);
  },
  maps: [demoMotoFuelMap, demoMotoIgnitionMap, demoMotoRevLimitMap],
  checksum: demoMotoChecksum,
};

export const demoDrivers: readonly Driver[] = [
  demoDriverCarA,
  demoDriverCarB,
  demoDriverMoto,
];
