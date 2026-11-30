import { EcuError } from "../errors.ts";

export type HexDumpOptions = {
  offset?: number;
  length?: number;
  width?: number;
  ascii?: boolean;
};

export function bytesToHex(bytes: Uint8Array): string {
  let result = "";
  for (let index = 0; index < bytes.length; index += 1) {
    result += bytes[index]!.toString(16).padStart(2, "0");
  }
  return result;
}

export function hexDump(bytes: Uint8Array, options: HexDumpOptions = {}): string {
  const offset = options.offset ?? 0;
  const width = options.width ?? 16;
  const ascii = options.ascii ?? true;
  const length = options.length ?? bytes.length - offset;

  if (!Number.isInteger(offset) || offset < 0 || offset > bytes.length) {
    throw new EcuError("INVALID_VALUE", `Invalid hex dump offset: ${offset}`, {
      offset,
      size: bytes.length,
    });
  }
  if (!Number.isInteger(width) || width <= 0) {
    throw new EcuError("INVALID_VALUE", `Invalid hex dump width: ${width}`, { width });
  }
  if (!Number.isInteger(length) || length < 0 || offset + length > bytes.length) {
    throw new EcuError("INVALID_VALUE", `Invalid hex dump length: ${length}`, {
      length,
      offset,
      size: bytes.length,
    });
  }
  if (length === 0) return "";

  const lines: string[] = [];
  for (let position = offset; position < offset + length; position += width) {
    const end = Math.min(position + width, offset + length);
    const hexParts: string[] = [];
    let asciiPart = "";

    for (let index = position; index < end; index += 1) {
      const byte = bytes[index]!;
      hexParts.push(byte.toString(16).padStart(2, "0"));
      asciiPart += byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : ".";
    }

    const hex = hexParts.join(" ").padEnd(width * 3 - 1, " ");
    const address = position.toString(16).padStart(8, "0");
    lines.push(
      ascii
        ? `${address}  ${hex}  |${asciiPart.padEnd(end - position, " ")}|`
        : `${address}  ${hex}`,
    );
  }

  return lines.join("\n");
}
