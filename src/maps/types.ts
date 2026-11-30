export type DType = "u8" | "u16" | "i16";
export type Endian = "be" | "le";

export type AxisDef = {
  name: string;
  unit?: string;
  values?: readonly number[];
};

export type MapDef = {
  id: string;
  name: string;
  address: number;
  rows: number;
  cols: number;
  dtype: DType;
  scale: number;
  offset: number;
  axisX: AxisDef;
  axisY: AxisDef;
  /** Defaults to big-endian, the convention used by the demo drivers. */
  endian?: Endian;
};

export type MapTable = {
  def: MapDef;
  data: number[][];
  dirty: boolean;
};

export const DTYPE_SIZE: Readonly<Record<DType, number>> = {
  u8: 1,
  u16: 2,
  i16: 2,
};
