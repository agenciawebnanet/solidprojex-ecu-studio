import { constants } from "node:fs";
import { access, rename, rm, writeFile } from "node:fs/promises";
import { EcuError } from "../errors.ts";

export type WriteBinaryOptions = {
  /**
   * Bytes preserved in a .bak file before the target is overwritten.
   * The session always supplies the pre-edit bytes; the low-level writer
   * only creates a backup when this option is present.
   */
  backupOf?: Uint8Array;
  /** Defaults to ".bak". */
  backupSuffix?: string;
};

export type WriteBinaryReport = {
  path: string;
  bytesWritten: number;
  backupPath: string | null;
};

async function exists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function nextBackupPath(target: string, suffix: string): Promise<string> {
  let candidate = `${target}${suffix}`;
  let index = 1;
  while (await exists(candidate)) {
    candidate = `${target}${suffix}.${index}`;
    index += 1;
  }
  return candidate;
}

export async function writeBinary(
  path: string,
  bytes: Uint8Array,
  options: WriteBinaryOptions = {},
): Promise<WriteBinaryReport> {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw new EcuError("EMPTY_FILE", "Refusing to write an empty binary", { path });
  }

  let backupPath: string | null = null;
  try {
    if (options.backupOf) {
      backupPath = await nextBackupPath(path, options.backupSuffix ?? ".bak");
      await writeFile(backupPath, options.backupOf);
    }

    const tempPath = `${path}.tmp-${process.pid}-${Date.now()}`;
    try {
      await writeFile(tempPath, bytes);
      await rename(tempPath, path);
    } catch (error) {
      try {
        await rm(tempPath, { force: true });
      } catch {
        // Best effort cleanup; the original error is more useful.
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof EcuError) throw error;
    throw new EcuError(
      "IO_ERROR",
      `Cannot write ${path}: ${error instanceof Error ? error.message : String(error)}`,
      { path, backupPath },
    );
  }

  return { path, bytesWritten: bytes.length, backupPath };
}
