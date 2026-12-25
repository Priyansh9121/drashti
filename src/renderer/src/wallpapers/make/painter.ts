import type { Ask } from './paint';

/*
 * A window's painter: one worker (paint-worker.ts), one picture at a time, the one the volunteer waits for first. A newer
 * wish for the same place takes the older one's turn, so "Another one" pressed five times paints the last. Started with
 * the first wish, gone with the window.
 */

export interface PaintOrder {
  ask: Omit<Ask, 'source'>;
  /** The library's picture it is made from, small. */
  from: ImageData | null;
  /** To be kept: a JPEG, told how far it is; else a picture to show. */
  keep: boolean;
}

export type PaintAnswer =
  { part: number } | { bitmap: ImageBitmap } | { jpeg: ArrayBuffer } | { why: string };

interface Wish {
  place: string;
  order: PaintOrder;
  first: boolean;
  tell: (part: number) => void;
  /** Null: another took its turn, or the window closed. */
  done: (answer: ImageBitmap | ArrayBuffer | null) => void;
  failed: (why: Error) => void;
}

export class Painter {
  private worker: Worker | null = null;
  private waiting: Wish[] = [];
  private now: Wish | null = null;

  /** Paint one for a place in the window (a tile, the sample); `first`: before the tiles still waiting. */
  show(place: string, order: Omit<PaintOrder, 'keep'>, first = false): Promise<ImageBitmap | null> {
    return this.wish(place, { ...order, keep: false }, first, () => undefined) as Promise<ImageBitmap | null>;
  }

  /** Paint one at the hall's size, as a JPEG. */
  keep(order: Omit<PaintOrder, 'keep'>, tell: (part: number) => void): Promise<ArrayBuffer | null> {
    return this.wish('keep', { ...order, keep: true }, true, tell) as Promise<ArrayBuffer | null>;
  }

  /** The window closes, or a picture being painted to be kept is not wanted: what is not done stays undone. */
  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    const left = this.now ? [this.now, ...this.waiting] : this.waiting;
    this.now = null;
    this.waiting = [];
    for (const wish of left) wish.done(null);
  }

  private wish(place: string, order: PaintOrder, first: boolean, tell: Wish['tell']): Promise<unknown> {
    return new Promise((done, failed) => {
      const older = this.waiting.findIndex((w) => w.place === place);
      if (older >= 0) this.waiting.splice(older, 1)[0]?.done(null);
      this.waiting.push({ place, order, first, tell, done, failed });
      this.next();
    });
  }

  private next(): void {
    if (this.now) return;
    const at = Math.max(
      0,
      this.waiting.findIndex((w) => w.first),
    );
    const wish = this.waiting.splice(at, 1)[0];
    if (!wish) return;
    this.now = wish;
    const over = (settle: () => void) => {
      this.now = null;
      settle();
      this.next();
    };
    this.worker ??= new Worker(new URL('./paint-worker.ts', import.meta.url), { type: 'module' });
    const failed = (why: string) => {
      // A computer short of memory, say: a new worker for the next wish.
      this.worker?.terminate();
      this.worker = null;
      over(() => {
        wish.failed(new Error(why || 'The picture could not be painted.'));
      });
    };
    this.worker.onmessage = ({ data }: MessageEvent<PaintAnswer>) => {
      if ('part' in data) wish.tell(data.part);
      else if ('why' in data) failed(data.why);
      else
        over(() => {
          wish.done('bitmap' in data ? data.bitmap : data.jpeg);
        });
    };
    this.worker.onerror = (e) => {
      failed(e.message);
    };
    this.worker.postMessage(wish.order);
  }
}
