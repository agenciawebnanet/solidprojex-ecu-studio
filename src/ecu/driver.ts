import type { MapDef } from "../maps/types.ts";
import type { ECUID } from "../types.ts";
import type { ChecksumSpec } from "./checksum/index.ts";

export type Driver = {
  id: string;
  ecu: Omit<ECUID, "driverId">;
  /**
   * Receives the complete binary, not just the header. Drivers whose
   * identification marker lives deeper in the image must check the size and
   * the bytes around that offset themselves.
   */
  matches(bytes: Uint8Array): boolean;
  maps: readonly MapDef[];
  /**
   * Optional. A driver without a checksum specification can decode maps,
   * but validation and save are blocked with UNSUPPORTED_CHECKSUM.
   */
  checksum?: ChecksumSpec;
  /** True when the definition is community-derived rather than OEM. */
  experimental?: boolean;
  /** Safety note shown in the UI next to the identified ECU. */
  notes?: string;
};

export function driverEcuId(driver: Driver | null): string | null {
  return driver ? driver.id : null;
}
