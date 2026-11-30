import type { MapDef } from "../maps/types.ts";
import type { ECUID } from "../types.ts";
import type { ChecksumSpec } from "./checksum/index.ts";

export type Driver = {
  id: string;
  ecu: Omit<ECUID, "driverId">;
  matches(signature: Uint8Array): boolean;
  maps: readonly MapDef[];
  /**
   * Optional. A driver without a checksum specification can decode maps,
   * but validation and save are blocked with UNSUPPORTED_CHECKSUM.
   */
  checksum?: ChecksumSpec;
};

export function driverEcuId(driver: Driver | null): string | null {
  return driver ? driver.id : null;
}
