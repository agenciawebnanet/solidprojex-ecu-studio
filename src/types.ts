export type ECUFile = {
  path: string;
  bytes: Uint8Array;
  size: number;
  /**
   * 32-bit FNV-1a fingerprint of the bytes captured at load time.
   * It is an integrity reference for the original artifact, not the ECU
   * checksum. The ECU checksum is owned by the driver (see ChecksumSpec).
   */
  checksumOriginal: number;
};

export type ECUID = {
  manufacturer: string;
  model: string;
  hw: string;
  sw: string;
  driverId: string | null;
};

export function unknownEcu(): ECUID {
  return {
    manufacturer: "unknown",
    model: "unknown",
    hw: "unknown",
    sw: "unknown",
    driverId: null,
  };
}
