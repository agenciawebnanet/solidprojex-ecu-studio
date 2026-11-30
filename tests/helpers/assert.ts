import { isEcuError, type ErrorCode } from "../../src/errors.ts";

export function codeIs(code: ErrorCode): (error: unknown) => boolean {
  return (error: unknown): boolean => isEcuError(error) && error.code === code;
}
