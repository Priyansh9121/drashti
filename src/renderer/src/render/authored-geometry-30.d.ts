interface Face30 {
  f: string;
  i: string;
  t: string;
  i2: string;
  t2: string;
  words: { t: string; s: string }[];
}
export interface Piece30 {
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
interface Spec30 {
  [key: string]: unknown;
}
export function buildAuthored30(
  s: { acc: string; met: string; nameSlots?: number },
  names: Name30[],
): {
  on: Record<string, [string, string, string, Piece30[]][]>;
  off: Record<string, [string, string, string, Piece30[]][]>;
  more: [string, string, string, Spec30][];
  fresh: [string, string, string, Spec30][];
  odd: [string, string, string, Spec30][];
  draw(this: void, on: boolean, spec: Spec30, state: { ph: string; cur: number; t: number }): Piece30[];
  draw3(this: void, on: boolean, spec: Spec30, state: { ph: string; cur: number; t: number }): Piece30[];
};
