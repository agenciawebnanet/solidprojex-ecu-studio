import { readFile } from "node:fs/promises";
import { EcuError } from "../errors.ts";
import type { ECUFile } from "../types.ts";
import { fingerprint32 } from "./fingerprint.ts";

export { fingerprint32 } from "./fingerprint.ts";

function isErrno(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

function readError(path: string, error: unknown): EcuError {
  if (isErrno(error, "ENOENT")) {
    return new EcuError("FILE_NOT_FOUND", `File not found: ${path}`, { path });
  }
  return new EcuError(
    "IO_ERROR",
    `Cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`,
    { path },
  );
}

export async function readBinary(path: string): Promise<Uint8Array> {
  let buffer: Uint8Array;
  try {
    buffer = await readFile(path);
  } catch (error) {
    throw readError(path, error);
  }
  if (buffer.length === 0) {
    throw new EcuError("EMPTY_FILE", `Empty binary: ${path}`, { path });
  }
  return new Uint8Array(buffer);
}

export async function load(path: string): Promise<ECUFile> {
  const bytes = await readBinary(path);
  return {
    path,
    bytes,
    size: bytes.length,
    checksumOriginal: fingerprint32(bytes),
  };
}

/** Returns null when the file does not exist; empty files are returned as empty arrays. */
export async function readFileIfExists(path: string): Promise<Uint8Array | null> {
  try {
    const buffer = await readFile(path);
    return new Uint8Array(buffer);
  } catch (error) {
    if (isErrno(error, "ENOENT")) return null;
    throw readError(path, error);
  }
}

export function isUnchanged(file: ECUFile): boolean {
  return fingerprint32(file.bytes) === file.checksumOriginal;
}
