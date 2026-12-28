import { mix } from '../kit';
import { TOLD } from './garland-shaders';

/** What the chip is told of one frame: things one after another, the farthest first. One list, used again in every frame. */
export class Things {
  readonly told: Float32Array;
  many = 0;

  constructor(readonly most: number) {
    this.told = new Float32Array(most * TOLD);
  }

  clear(): void {
    this.many = 0;
  }

  /** Begins one: its middle, half its size, its turn, what it is, and how strong. Where it has its numbers; -1 if there is no room. */
  private begin(
    x: number,
    y: number,
    halfWide: number,
    halfHigh: number,
    turn: number,
    what: number,
    strong: number,
  ): number {
    if (this.many >= this.most) return -1;
    const at = this.many++ * TOLD;
    const { told } = this;
    told[at] = x;
    told[at + 1] = y;
    told[at + 2] = halfWide;
    told[at + 3] = halfHigh;
    told[at + 4] = turn;
    told[at + 5] = what;
    told[at + 6] = strong;
    told[at + 7] = 0;
    return at;
  }

  /** The part of the sheet `box` begins with (its middle, half its size), so large, with so much of the others' shade. */
  picture(
    box: ArrayLike<number>,
    x: number,
    y: number,
    large = 1,
    turn = 0,
    shade = 0,
    strong = 1,
    narrow = 1,
  ): void {
    const at = this.begin(x, y, (box[2] ?? 0) * large * narrow, (box[3] ?? 0) * large, turn, 0, strong);
    if (at < 0) return;
    for (let i = 0; i < 4; i++) this.told[at + 8 + i] = box[i] ?? 0;
    this.told[at + 16] = shade;
  }

  /** As `picture`, of another size than its own, or the other way round. */
  part(
    cx: number,
    cy: number,
    halfWide: number,
    halfHigh: number,
    x: number,
    y: number,
    wide: number,
    high: number,
    turn = 0,
  ): void {
    const at = this.begin(x, y, wide, high, turn, 0, 1);
    if (at < 0) return;
    const { told } = this;
    told[at + 8] = cx;
    told[at + 9] = cy;
    told[at + 10] = halfWide;
    told[at + 11] = halfHigh;
    told[at + 16] = 0;
  }

  /** Two pictures of one flower that turns: `turned` of the way from the first's shape to the second's, `over` from its picture to the other. */
  between(
    first: ArrayLike<number>,
    second: ArrayLike<number>,
    turned: number,
    over: number,
    x: number,
    y: number,
    large: number,
    turn: number,
    shade: number,
  ): void {
    const wide = mix(first[2] ?? 0, second[2] ?? 0, turned) * large;
    const high = mix(first[3] ?? 0, second[3] ?? 0, turned) * large;
    const at = this.begin(x, y, wide, high, turn, 0, 1);
    if (at < 0) return;
    const { told } = this;
    told[at + 7] = over;
    for (let i = 0; i < 4; i++) {
      told[at + 8 + i] = first[i] ?? 0;
      told[at + 12 + i] = second[i] ?? 0;
    }
    told[at + 16] = shade;
  }

  /** A shade or a light with nothing in it: `what` of garland-shaders.ts. */
  soft(
    what: number,
    x: number,
    y: number,
    wide: number,
    high: number,
    strong: number,
    r = 0,
    g = 0,
    b = 0,
  ): void {
    const at = this.begin(x, y, wide, high, 0, what, strong);
    if (at < 0) return;
    this.told[at + 16] = r;
    this.told[at + 17] = g;
    this.told[at + 18] = b;
  }
}
