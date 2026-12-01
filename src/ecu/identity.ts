import { unknownEcu, type ECUFile, type ECUID } from "../types.ts";
import type { Driver } from "./driver.ts";
import { registeredDrivers } from "./drivers/index.ts";

/**
 * Legacy header slice length. Drivers now receive the complete binary, so
 * this helper is only kept for callers that need a short signature preview.
 */
export const SIGNATURE_LENGTH = 64;

export function extractSignature(bytes: Uint8Array, length = SIGNATURE_LENGTH): Uint8Array {
  if (!Number.isInteger(length) || length <= 0) return new Uint8Array(0);
  return bytes.slice(0, Math.min(length, bytes.length));
}

export function matchDriver(
  file: ECUFile,
  drivers: readonly Driver[] = registeredDrivers,
): Driver | null {
  for (const driver of drivers) {
    if (driver.matches(file.bytes)) return driver;
  }
  return null;
}

export function toEcuId(driver: Driver | null): ECUID {
  if (!driver) return unknownEcu();
  return { ...driver.ecu, driverId: driver.id };
}

export async function identify(
  file: ECUFile,
  drivers: readonly Driver[] = registeredDrivers,
): Promise<ECUID> {
  return toEcuId(matchDriver(file, drivers));
}
