import type { MapDef } from "../../maps/types.ts";
import type { ChecksumSpec } from "../checksum/index.ts";
import type { Driver } from "../driver.ts";

/**
 * Bosch Motronic M2.7 — Fiat Punto GT 1.4 Turbo (ECU 0 261 203 099).
 *
 * This is a REAL driver, but it is based on the community TunerPro XDF
 * "FiatPunto_099.xdf" (HakenTT / Revlimit), not on an OEM definition.
 * Map addresses and axis labels come from that XDF. The checksum rule was
 * verified against a reference 099 dump ("FiatPuntoGt099_140.bin"): the
 * 16-bit big-endian sum of 0x0000..0x7EE4 equals the value stored at 0x7EE5.
 *
 * The dump format is a 32 KiB (0x8000) image with the ASCII marker
 * "0000000M2.7" inside the code area (0x3E00..0x4000 in the known dumps).
 */
export const M27_FILE_SIZE = 0x8000;
export const M27_MARKER = "0000000M2.7";
export const M27_MARKER_SEARCH_START = 0x3e00;
export const M27_MARKER_SEARCH_END = 0x4000;
export const M27_CHECKSUM_OFFSET = 0x7ee5;
export const M27_CHECKSUM_END = 0x7ee5;

const WOT_RPM = [
  660, 800, 1160, 1480, 1760, 2160, 2360, 2640, 3360, 3760, 4160, 4560, 5160,
  5680, 5960, 6480,
] as const;
const WOT_LOAD = [61, 76, 91, 106, 121, 136, 151] as const;
const IDLE_RPM = [400, 600, 1000, 1500, 1800, 2000, 2200, 2480] as const;
const IDLE_LOAD = [1, 1.5] as const;
const FUEL_IDLE_LOAD = [0, 1, 2, 3] as const;
const FUEL_IDLE_ROWS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const TEMP_C = [-40, -18, 0, 14, 33, 88] as const;
const INDEX_5 = [0, 1, 2, 3, 4] as const;
const INDEX_6 = [0, 1, 2, 3, 4, 5] as const;
const INDEX_7 = [0, 1, 2, 3, 4, 5, 6] as const;
const INDEX_16 = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
] as const;

/**
 * All M2.7 tables use unsigned 8-bit cells with a 1:1 scale, as declared by
 * the XDF. Axis values are the XDF labels; empty XDF labels fall back to the
 * row/column index in the UI.
 */
export const m27Maps: readonly MapDef[] = [
  {
    id: "ignition-idle",
    name: "Ignition idle",
    address: 0x6969,
    rows: 8,
    cols: 2,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Load", values: IDLE_LOAD },
    axisY: { name: "RPM", unit: "rpm", values: IDLE_RPM },
  },
  {
    id: "ignition-wot",
    name: "Ignition WOT",
    address: 0x6994,
    rows: 16,
    cols: 7,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Load", values: WOT_LOAD },
    axisY: { name: "RPM", unit: "rpm", values: WOT_RPM },
  },
  {
    id: "ignition-pt",
    name: "Ignition part throttle",
    address: 0x6a28,
    rows: 16,
    cols: 16,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Load", values: INDEX_16 },
    axisY: { name: "RPM", unit: "rpm", values: WOT_RPM },
  },
  {
    id: "coil-dwell",
    name: "Ignition coil dwell",
    address: 0x6f6d,
    rows: 12,
    cols: 7,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Index", values: INDEX_7 },
    axisY: { name: "Row" },
  },
  {
    id: "fuel-idle",
    name: "Fuel idle",
    address: 0x6b4c,
    rows: 8,
    cols: 4,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Load", values: FUEL_IDLE_LOAD },
    axisY: { name: "Row", values: FUEL_IDLE_ROWS },
  },
  {
    id: "fuel-wot",
    name: "Fuel WOT",
    address: 0x6b93,
    rows: 16,
    cols: 7,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Load", values: WOT_LOAD },
    axisY: { name: "RPM", unit: "rpm", values: WOT_RPM },
  },
  {
    id: "fuel-pt",
    name: "Fuel part throttle",
    address: 0x6c27,
    rows: 16,
    cols: 16,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Load", values: INDEX_16 },
    axisY: { name: "RPM", unit: "rpm", values: WOT_RPM },
  },
  {
    id: "temp-enrichment",
    name: "Temperature enrichment",
    address: 0x688e,
    rows: 6,
    cols: 1,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Enrichment" },
    axisY: { name: "Temp", unit: "°C", values: TEMP_C },
  },
  {
    id: "idle-neutral",
    name: "Idle valve neutral",
    address: 0x7014,
    rows: 5,
    cols: 6,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Index", values: INDEX_6 },
    axisY: { name: "Row" },
  },
  {
    id: "idle-gear",
    name: "Idle valve in gear",
    address: 0x7041,
    rows: 5,
    cols: 6,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Index", values: INDEX_6 },
    axisY: { name: "Row" },
  },
  {
    id: "unknown-6871",
    name: "Unknown 0x6871",
    address: 0x6871,
    rows: 5,
    cols: 1,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Value" },
    axisY: { name: "Row", values: INDEX_5 },
  },
  {
    id: "boost-possible",
    name: "Unknown 0x71B9 (boost)",
    address: 0x71b9,
    rows: 6,
    cols: 6,
    dtype: "u8",
    scale: 1,
    offset: 0,
    axisX: { name: "Index", values: INDEX_6 },
    axisY: { name: "Row" },
  },
];

export const m27Checksum: ChecksumSpec = {
  algorithm: "sum16",
  offset: M27_CHECKSUM_OFFSET,
  width: 2,
  endian: "be",
  start: 0,
  end: M27_CHECKSUM_END,
};

/** Finds the M2.7 identification string without assuming a fixed offset. */
export function hasM27Marker(bytes: Uint8Array): boolean {
  if (bytes.length !== M27_FILE_SIZE) return false;
  const last = Math.min(
    M27_MARKER_SEARCH_END,
    bytes.length - M27_MARKER.length,
  );
  for (let offset = M27_MARKER_SEARCH_START; offset <= last; offset += 1) {
    let found = true;
    for (let index = 0; index < M27_MARKER.length; index += 1) {
      if (bytes[offset + index] !== M27_MARKER.charCodeAt(index)) {
        found = false;
        break;
      }
    }
    if (found) return true;
  }
  return false;
}

export const boschM27PuntoGtDriver: Driver = {
  id: "bosch-m27-fiat-punto-gt",
  ecu: {
    manufacturer: "Fiat",
    model: "Punto GT 1.4 Turbo",
    hw: "Bosch 0 261 203 099",
    sw: "1267358100",
  },
  matches(bytes) {
    return hasM27Marker(bytes);
  },
  maps: m27Maps,
  checksum: m27Checksum,
  experimental: true,
  notes:
    "Experimental: mapas da definição comunitária TunerPro para a ECU 099; não é uma definição OEM. Checksum validado em um dump 099 de referência. Confira o arquivo antes de gravar na ECU.",
};
