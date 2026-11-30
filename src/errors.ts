export const ERROR_CODES = [
  "EMPTY_FILE",
  "FILE_NOT_FOUND",
  "IO_ERROR",
  "DRIVER_NOT_FOUND",
  "MAP_NOT_FOUND",
  "MAP_OUT_OF_BOUNDS",
  "UNSUPPORTED_DTYPE",
  "UNSUPPORTED_CHECKSUM",
  "CHECKSUM_MISMATCH",
  "INVALID_STATE",
  "INVALID_VALUE",
  "VALUE_OUT_OF_RANGE",
  "INVALID_MAP_DEFINITION",
  "SAVE_BLOCKED",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ErrorDetails = Record<string, unknown>;

export class EcuError extends Error {
  readonly code: ErrorCode;
  readonly details: Readonly<ErrorDetails>;

  constructor(code: ErrorCode, message?: string, details: ErrorDetails = {}) {
    super(message ?? code);
    this.name = "EcuError";
    this.code = code;
    this.details = Object.freeze({ ...details });
  }
}

export function isEcuError(error: unknown): error is EcuError {
  return error instanceof EcuError;
}

export function assertEcu(
  condition: unknown,
  code: ErrorCode,
  message?: string,
  details: ErrorDetails = {},
): asserts condition {
  if (!condition) throw new EcuError(code, message, details);
}
