import { resolve } from "node:path";
import { load as loadBinary, readFileIfExists } from "../bin/reader.ts";
import { writeBinary } from "../bin/writer.ts";
import { applyChecksum, verifyChecksum } from "../ecu/checksum/index.ts";
import type { Driver } from "../ecu/driver.ts";
import { registeredDrivers } from "../ecu/drivers/index.ts";
import { matchDriver, toEcuId } from "../ecu/identity.ts";
import { EcuError, isEcuError, type ErrorCode } from "../errors.ts";
import { Logger, type LogEntry } from "../log/logger.ts";
import { decodeMap } from "../maps/decoder.ts";
import { encodeMap } from "../maps/encoder.ts";
import { replaceTableData, setCell } from "../maps/edit.ts";
import type { MapDef, MapTable } from "../maps/types.ts";
import type { ECUFile, ECUID } from "../types.ts";
import type { SessionState } from "./types.ts";

export type { SessionState } from "./types.ts";

export type ChecksumReport =
  | {
      ok: true;
      corrected: boolean;
      expected: number;
      storedBefore: number;
      storedAfter: number;
    }
  | {
      ok: false;
      code: ErrorCode;
      message: string;
      expected?: number;
      stored?: number;
    };

export type SaveReport = {
  path: string;
  bytesWritten: number;
  backupPath: string | null;
  checksum: number;
};

export type SessionOptions = {
  drivers?: readonly Driver[];
  logger?: Logger;
  now?: () => Date;
};

const READ_STATES: readonly SessionState[] = [
  "IDENTIFIED",
  "EDITED",
  "VALIDATED",
  "SAVED",
  "ERROR",
];

const EDIT_STATES: readonly SessionState[] = [
  "IDENTIFIED",
  "EDITED",
  "VALIDATED",
  "ERROR",
];

function samePath(left: string, right: string): boolean {
  const a = resolve(left);
  const b = resolve(right);
  return process.platform === "win32"
    ? a.toLowerCase() === b.toLowerCase()
    : a === b;
}

export class RemapSession {
  private stateValue: SessionState = "IDLE";
  private fileValue: ECUFile | null = null;
  private ecuValue: ECUID | null = null;
  private driverValue: Driver | null = null;
  private originalBytes: Uint8Array | null = null;
  private readonly tables = new Map<string, MapTable>();
  private readonly drivers: readonly Driver[];
  private readonly logger: Logger;

  constructor(options: SessionOptions = {}) {
    this.drivers = options.drivers ?? registeredDrivers;
    this.logger = options.logger ?? new Logger(options.now ? { now: options.now } : {});
  }

  get state(): SessionState {
    return this.stateValue;
  }

  get file(): ECUFile | null {
    return this.fileValue;
  }

  get ecu(): ECUID | null {
    return this.ecuValue;
  }

  get driver(): Driver | null {
    return this.driverValue;
  }

  get logs(): readonly LogEntry[] {
    return this.logger.entries;
  }

  async load(path: string): Promise<ECUFile> {
    const file = await loadBinary(path);
    this.fileValue = file;
    this.originalBytes = file.bytes.slice();
    this.ecuValue = null;
    this.driverValue = null;
    this.tables.clear();
    this.stateValue = "LOADED";
    this.logger.log("LOAD", {
      path,
      size: file.size,
      fingerprint: file.checksumOriginal,
    });
    return file;
  }

  async identify(): Promise<ECUID> {
    this.requireState(["LOADED"], "identify");
    const file = this.requireFile();
    const driver = matchDriver(file, this.drivers);
    this.driverValue = driver;
    this.ecuValue = toEcuId(driver);
    this.stateValue = driver ? "IDENTIFIED" : "RAW";
    this.logger.log("IDENTIFY", {
      ecuId: driver ? driver.id : null,
      manufacturer: this.ecuValue.manufacturer,
      model: this.ecuValue.model,
      hw: this.ecuValue.hw,
      sw: this.ecuValue.sw,
      driverFound: driver !== null,
    });
    return this.ecuValue;
  }

  listMaps(): readonly MapDef[] {
    return this.driverValue ? this.driverValue.maps : [];
  }

  getTable(mapId: string): MapTable {
    this.requireReadable("getTable");
    const cached = this.tables.get(mapId);
    if (cached) return cached;

    const def = this.findMap(mapId);
    const table = decodeMap(this.requireFile(), def);
    this.tables.set(mapId, table);
    this.logger.log("DECODE", {
      ecuId: this.driverValue?.id ?? null,
      mapId,
      rows: def.rows,
      cols: def.cols,
      address: def.address,
    });
    return table;
  }

  editCell(mapId: string, row: number, col: number, value: number): MapTable {
    this.requireEditable("editCell");
    const table = this.getTable(mapId);
    const previous = table.data[row]?.[col];

    setCell(table, row, col, value);
    this.stateValue = "EDITED";
    this.logger.log("EDIT", {
      ecuId: this.driverValue?.id ?? null,
      mapId,
      row,
      col,
      previous,
      value,
    });
    return table;
  }

  editMap(mapId: string, data: number[][]): MapTable {
    this.requireEditable("editMap");
    const table = this.getTable(mapId);
    replaceTableData(table, data);
    this.stateValue = "EDITED";
    this.logger.log("EDIT", {
      ecuId: this.driverValue?.id ?? null,
      mapId,
      rows: data.length,
      cols: data[0]?.length ?? 0,
      mode: "replace",
    });
    return table;
  }

  async validateChecksum(): Promise<ChecksumReport> {
    this.requireState(["EDITED"], "validateChecksum");
    const file = this.requireFile();
    const driver = this.requireDriver();

    try {
      for (const table of this.tables.values()) {
        const wasDirty = table.dirty;
        encodeMap(file, table);
        if (wasDirty) {
          this.logger.log("ENCODE", {
            ecuId: driver.id,
            mapId: table.def.id,
            address: table.def.address,
          });
        }
      }
    } catch (error) {
      this.stateValue = "ERROR";
      this.logger.log("ERROR", {
        ecuId: driver.id,
        code: isEcuError(error) ? error.code : "INVALID_VALUE",
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }

    const spec = driver.checksum;
    if (!spec) {
      this.stateValue = "ERROR";
      const message = `Driver ${driver.id} does not define a checksum algorithm`;
      this.logger.log("ERROR", {
        ecuId: driver.id,
        code: "UNSUPPORTED_CHECKSUM",
        message,
      });
      return { ok: false, code: "UNSUPPORTED_CHECKSUM", message };
    }

    const before = verifyChecksum(file.bytes, spec);
    let corrected = false;
    if (!before.ok) {
      applyChecksum(file.bytes, spec);
      corrected = true;
    }
    const after = verifyChecksum(file.bytes, spec);

    if (!after.ok) {
      this.stateValue = "ERROR";
      const message = `Checksum mismatch: expected 0x${after.expected.toString(16)}, stored 0x${after.stored.toString(16)}`;
      this.logger.log("ERROR", {
        ecuId: driver.id,
        code: "CHECKSUM_MISMATCH",
        expected: after.expected,
        stored: after.stored,
      });
      return {
        ok: false,
        code: "CHECKSUM_MISMATCH",
        message,
        expected: after.expected,
        stored: after.stored,
      };
    }

    this.stateValue = "VALIDATED";
    this.logger.log("VALIDATE", {
      ecuId: driver.id,
      corrected,
      expected: after.expected,
      storedBefore: before.stored,
      storedAfter: after.stored,
    });
    return {
      ok: true,
      corrected,
      expected: after.expected,
      storedBefore: before.stored,
      storedAfter: after.stored,
    };
  }

  async save(outPath?: string): Promise<SaveReport> {
    this.requireState(["VALIDATED"], "save");
    const file = this.requireFile();
    const driver = this.requireDriver();
    const spec = driver.checksum;

    if (!spec) {
      throw new EcuError(
        "UNSUPPORTED_CHECKSUM",
        `Driver ${driver.id} does not define a checksum algorithm`,
        { driverId: driver.id },
      );
    }

    for (const table of this.tables.values()) {
      if (table.dirty) {
        throw new EcuError(
          "SAVE_BLOCKED",
          `Map ${table.def.id} has uncommitted edits`,
          { mapId: table.def.id },
        );
      }
    }

    const check = verifyChecksum(file.bytes, spec);
    if (!check.ok) {
      this.stateValue = "ERROR";
      this.logger.log("ERROR", {
        ecuId: driver.id,
        code: "CHECKSUM_MISMATCH",
        expected: check.expected,
        stored: check.stored,
      });
      throw new EcuError(
        "CHECKSUM_MISMATCH",
        `Checksum mismatch: expected 0x${check.expected.toString(16)}, stored 0x${check.stored.toString(16)}`,
        { expected: check.expected, stored: check.stored },
      );
    }

    const target = outPath ?? file.path;
    const original = this.originalBytes;
    if (!original) {
      throw new EcuError("INVALID_STATE", "Original bytes are missing from the session", {
        state: this.stateValue,
      });
    }

    let backupOf: Uint8Array;
    if (samePath(target, file.path)) {
      backupOf = original;
    } else {
      const existing = await readFileIfExists(target);
      backupOf = existing ?? original;
    }

    const report = await writeBinary(target, file.bytes, { backupOf });
    this.stateValue = "SAVED";
    this.logger.log("SAVE", {
      ecuId: driver.id,
      path: target,
      bytes: report.bytesWritten,
      backupPath: report.backupPath,
      checksum: check.expected,
    });

    return {
      path: target,
      bytesWritten: report.bytesWritten,
      backupPath: report.backupPath,
      checksum: check.expected,
    };
  }

  toJSONL(): string {
    return this.logger.toJSONL();
  }

  private requireState(allowed: readonly SessionState[], action: string): void {
    if (!allowed.includes(this.stateValue)) {
      throw new EcuError(
        "INVALID_STATE",
        `Cannot ${action} in state ${this.stateValue}`,
        { state: this.stateValue, allowed: [...allowed], action },
      );
    }
  }

  private requireReadable(action: string): void {
    if (this.stateValue === "RAW") {
      throw new EcuError(
        "DRIVER_NOT_FOUND",
        `Cannot ${action}: ECU is in RAW read-only mode`,
        { state: this.stateValue },
      );
    }
    if (!this.driverValue) {
      throw new EcuError("INVALID_STATE", `Cannot ${action} before identify()`, {
        state: this.stateValue,
      });
    }
    if (!READ_STATES.includes(this.stateValue)) {
      throw new EcuError("INVALID_STATE", `Cannot ${action} in state ${this.stateValue}`, {
        state: this.stateValue,
      });
    }
  }

  private requireEditable(action: string): void {
    if (this.stateValue === "RAW") {
      throw new EcuError(
        "DRIVER_NOT_FOUND",
        `Cannot ${action}: no driver identified (RAW mode is read-only)`,
        { state: this.stateValue },
      );
    }
    if (!this.driverValue) {
      throw new EcuError("INVALID_STATE", `Cannot ${action} before identify()`, {
        state: this.stateValue,
      });
    }
    if (!EDIT_STATES.includes(this.stateValue)) {
      throw new EcuError("INVALID_STATE", `Cannot ${action} in state ${this.stateValue}`, {
        state: this.stateValue,
      });
    }
  }

  private requireFile(): ECUFile {
    if (!this.fileValue) {
      throw new EcuError("INVALID_STATE", "No file loaded", { state: this.stateValue });
    }
    return this.fileValue;
  }

  private requireDriver(): Driver {
    if (!this.driverValue) {
      throw new EcuError("DRIVER_NOT_FOUND", "No driver identified", {
        state: this.stateValue,
      });
    }
    return this.driverValue;
  }

  private findMap(mapId: string): MapDef {
    const def = this.driverValue?.maps.find((map) => map.id === mapId);
    if (!def) {
      throw new EcuError("MAP_NOT_FOUND", `Map not found: ${mapId}`, { mapId });
    }
    return def;
  }
}
