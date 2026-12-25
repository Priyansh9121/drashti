interface Face30 {
  f: string;
  i: string;
  t: string;
  i2: string;
  t2: string;
  words: { t: string; s: string }[];
}
export interface Piece30 {
  fit?: { key: string; width: number; max: number };
  o: string;
  r: string;
  faces: Face30[];
}
interface Name30 {
  n: string;
  r: string;
  i: string;
  s: string;
}
type Spec30 = Record<string, unknown>;
export function nameUnits30(name: string): string[];
export function buildAuthored30(
  s: {
    acc: string;
    met: string;
    nameSlots?: number;
    now?: number;
    fitWidths?: Readonly<Record<string, number>>;
    tileWidths?: readonly number[];
  },
  names: Name30[],
): {
  on: Record<string, [string, string, string, Piece30[]][]>;
  off: Record<string, [string, string, string, Piece30[]][]>;
  more: [string, string, string, Spec30][];
  fresh: [string, string, string, Spec30][];
  odd: [string, string, string, Spec30][];
  draw: (on: boolean, spec: Spec30, state: { ph: string; cur: number; t: number }) => Piece30[];
  draw3: (on: boolean, spec: Spec30, state: { ph: string; cur: number; t: number }) => Piece30[];
};
