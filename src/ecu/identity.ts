import { unknownEcu, type ECUFile, type ECUID } from "../types.ts";
import type { Driver } from "./driver.ts";
import { demoDrivers } from "./drivers/index.ts";

export const SIGNATURE_LENGTH = 64;

export function extractSignature(bytes: Uint8Array, length = SIGNATURE_LENGTH): Uint8Array {
  if (!Number.isInteger(length) || length <= 0) return new Uint8Array(0);
  return bytes.slice(0, Math.min(length, bytes.length));
}

export function matchDriver(
  file: ECUFile,
  drivers: readonly Driver[] = demoDrivers,
): Driver | null {
  const signature = extractSignature(file.bytes);
  for (const driver of drivers) {
    if (driver.matches(signature)) return driver;
  }
  return null;
}

export function toEcuId(driver: Driver | null): ECUID {
  if (!driver) return unknownEcu();
  return { ...driver.ecu, driverId: driver.id };
}

export async function identify(
  file: ECUFile,
  drivers: readonly Driver[] = demoDrivers,
): Promise<ECUID> {
  return toEcuId(matchDriver(file, drivers));
}
