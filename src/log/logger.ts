export type LogStep =
  | "LOAD"
  | "IDENTIFY"
  | "DECODE"
  | "EDIT"
  | "ENCODE"
  | "VALIDATE"
  | "SAVE"
  | "ERROR";

export type LogEntry = {
  step: LogStep;
  ecuId: string | null;
  mapId: string | null;
  timestamp: string;
  [key: string]: unknown;
};

export type LogFields = {
  ecuId?: string | null;
  mapId?: string | null;
  [key: string]: unknown;
};

export type LoggerOptions = {
  now?: () => Date;
  sink?: (entry: LogEntry) => void;
  retain?: boolean;
};

export class Logger {
  readonly entries: LogEntry[] = [];
  private readonly clock: () => Date;
  private readonly sink: ((entry: LogEntry) => void) | undefined;
  private readonly retain: boolean;

  constructor(options: LoggerOptions = {}) {
    this.clock = options.now ?? (() => new Date());
    this.sink = options.sink;
    this.retain = options.retain ?? true;
  }

  log(step: LogStep, fields: LogFields = {}): LogEntry {
    const { ecuId = null, mapId = null, ...rest } = fields;
    const entry: LogEntry = {
      step,
      ecuId: ecuId ?? null,
      mapId: mapId ?? null,
      timestamp: this.clock().toISOString(),
      ...rest,
    };

    if (this.retain) this.entries.push(entry);
    if (this.sink) this.sink(entry);
    return entry;
  }

  toJSONL(): string {
    return this.entries.map((entry) => JSON.stringify(entry)).join("\n");
  }

  clear(): void {
    this.entries.length = 0;
  }
}
