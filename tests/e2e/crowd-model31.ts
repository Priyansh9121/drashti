import type { PlayItem } from '../../src/main/engine/playlist-source';

/*
 * A small show of the manual's words (docs/manual/live.md, keys.md, phones.md), never the engine's own code: what is in
 * the hall, where the show is, what Next will put up, and what Back, Oops and Put it back bring (alpha.31, the hard
 * testing's field "crowd"). The engine is checked against it, order after order, in src/main/engine/crowd31.test.ts, and
 * the real window with several helpers pressing at once in a31-hard-crowd.strict.ts.
 */

/** A slide or a playlist's row as the model has it: deleted, it keeps the place it left. */
export interface Entry {
  id: string;
  gone: boolean;
  /** Its presentation replaced since: the slide of the new version in its place. */
  now?: Entry;
}
export interface Slide extends Entry {
  words: string;
}
export interface Row extends Entry {
  item: PlayItem | null;
}
export interface Up {
  slide: { pres: string; id: string; words: string } | null;
  picture: string | null;
}
export interface At {
  row: Row | null;
  pres: string | null;
  slide: Slide | null;
  /** The presentation's slides when the show was last there. */
  among?: readonly Slide[];
}
type Cover = 'blackout' | 'wallpaper' | null;

/** A small show of the manual's words. A change of the library never moves the hall but for the words of what is up. */
export class Model {
  readonly pres = new Map<string, Slide[]>();
  rows: Row[] = [];
  up: Up = { slide: null, picture: null };
  at: At = { row: null, pres: null, slide: null };
  cover: Cover = null;
  /** Before each of the last 20 changes, and the cover it left. */
  oops: { up: Up; at: At; cover: Cover; left: Cover }[] = [];
  /** Before each Next, while nothing but Back and Next has happened since; and whether others changed its slides since. */
  nexts: { up: Up; at: At; changed?: boolean }[] = [];
  cleared: { up: Up; cover: Cover } | null = null;

  /** The next entry (1) or the one before (-1) that is still there. */
  beside<T extends Entry>(list: readonly T[], from: T, delta: 1 | -1): T | null {
    for (let i = list.indexOf(from) + delta; i >= 0 && i < list.length; i += delta)
      if (list[i]?.gone === false) return list[i] ?? null;
    return null;
  }

  living(pres: string): Slide[] {
    return (this.pres.get(pres) ?? []).filter((s) => !s.gone);
  }

  private slideNow(at: At): Slide | null {
    let slide = at.slide;
    while (slide?.now) slide = slide.now as Slide;
    return slide;
  }

  private to(row: Row | null, pres: string, slide: Slide): { up: Up; at: At } {
    return {
      up: { slide: { pres, id: slide.id, words: slide.words }, picture: this.up.picture },
      at: { row, pres, slide, among: this.living(pres) },
    };
  }

  private start(row: Row, last: boolean): { up: Up; at: At } | null {
    if (!row.item) return null;
    if (row.item.kind === 'media')
      return { up: { slide: null, picture: row.item.mediaId }, at: { row, pres: null, slide: null } };
    if (row.item.kind !== 'presentation') return null;
    const slide = this.living(row.item.presentationId).at(last ? -1 : 0);
    return slide ? this.to(row, row.item.presentationId, slide) : null;
  }

  /** What the next row that can play (or the one before) puts up. */
  row(delta: 1 | -1, last: boolean): { up: Up; at: At } | null {
    for (let row = this.at.row; row;) {
      row = this.beside(this.rows, row, delta);
      const started = row && this.start(row, last);
      if (started) return started;
    }
    return null;
  }

  /** What Next (1) puts up, or the slide before (-1): along the presentation, then on into the playlist's rows. */
  step(delta: 1 | -1, within = false): { up: Up; at: At } | null {
    const slide = this.slideNow(this.at);
    if (slide && this.at.pres !== null) {
      const next = this.beside(this.pres.get(this.at.pres) ?? [], slide, delta);
      if (next) return this.to(this.at.row, this.at.pres, next);
    }
    return within ? null : this.row(delta, delta < 0);
  }

  /** What Next will show, named as Up next names it. */
  promised(): string | null {
    const next = this.step(1);
    return next ? (next.up.slide?.id ?? next.up.picture) : null;
  }

  change(to: { up: Up; at: At }, how: 'next' | 'back' | 'put' | 'clear'): void {
    const was = { up: this.up, at: this.at, cover: this.cover };
    // What is up already, put up again: only seen again.
    if (
      JSON.stringify([to.up, to.at.row?.id]) === JSON.stringify([was.up, was.at.row?.id]) &&
      to.at.slide === was.at.slide
    ) {
      if (how !== 'clear') this.cover = null;
      return;
    }
    this.up = to.up;
    this.at = to.at;
    // Putting anything up takes either cover off, so it is seen.
    if (how !== 'clear' && (to.up.slide || to.up.picture)) this.cover = null;
    this.oops = [...this.oops, { ...was, left: this.cover }].slice(-20);
    this.nexts = how === 'next' ? [...this.nexts, was] : how === 'back' ? this.nexts.slice(0, -1) : [];
    if (how !== 'clear') this.cleared = null;
  }

  next(within = false): void {
    const to = this.step(1, within);
    if (to) this.change(to, 'next');
  }

  /**
   * Back undoes the last Next; else it goes to the slide before. Either is right once others changed the slides: the one
   * the hall has now (its slide and picture).
   */
  back(hall: { slide: string | null; picture: string | null } | null, within = false): void {
    const was = within ? undefined : this.nexts.at(-1);
    const before = this.step(-1, within);
    const undone = was ? { at: was.at, up: this.fresh(was.up) } : null;
    const came = (to: { up: Up } | null) =>
      to !== null && (to.up.slide?.id ?? null) === hall?.slide && to.up.picture === hall.picture;
    if (undone && (!was?.changed || came(undone))) this.change(undone, 'back');
    else if (before) this.change(before, 'put');
  }

  nextRow(delta: 1 | -1): void {
    const to = this.row(delta, false);
    if (to) this.change(to, delta > 0 ? 'next' : 'put');
  }

  press(pres: string, id: string, index: number, row: Row | null): void {
    const list = this.living(pres);
    const slide = list.find((s) => s.id === id) ?? list[index];
    if (slide) this.change(this.to(row && !row.gone ? row : null, pres, slide), 'put');
  }

  pressRow(row: Row): void {
    const to = row.gone ? null : this.start(row, false);
    if (to) this.change(to, 'put');
  }

  /** What was up, with the words its slide has now. */
  private fresh(up: Up): Up {
    const { slide } = up;
    const now = slide && this.living(slide.pres).find((s) => s.id === slide.id);
    return slide && now ? { ...up, slide: { ...slide, words: now.words } } : up;
  }

  takeBack(): void {
    const was = this.oops.pop();
    if (!was) return;
    this.up = this.fresh(was.up);
    this.at = was.at;
    const seen = Boolean(this.up.slide ?? this.up.picture);
    // A cover the change took off is on again; one put on since comes off, so what comes back is seen.
    if (was.cover === null) this.cover = seen ? null : this.cover;
    else this.cover = was.left === null || this.cover === was.cover ? was.cover : seen ? null : this.cover;
    this.nexts = [];
    this.cleared = null;
  }

  clearAll(): void {
    if (!this.up.slide && !this.up.picture) return;
    const cleared = { up: this.up, cover: this.cover };
    this.change({ up: { slide: null, picture: null }, at: this.at }, 'clear');
    this.cleared = cleared;
  }

  putBack(): void {
    if (!this.cleared) return;
    const { up, cover } = this.cleared;
    const now = this.cover;
    this.change({ up: this.fresh(up), at: this.at }, 'put');
    // Under Black-out or the Wallpaper if that one is still on.
    this.cover = cover !== null && now === cover ? cover : null;
    const last = this.oops.at(-1);
    if (last) last.left = this.cover;
  }

  coverPressed(cover: 'blackout' | 'wallpaper'): void {
    this.cover = this.cover === cover ? null : cover;
  }

  /** The words up are the library's words (a slide deleted since keeps those it had). */
  libraryChanged(pres: string | null): void {
    this.up = this.fresh(this.up);
    for (const next of this.nexts)
      if (pres === null || pres === next.at.pres || pres === this.at.pres) next.changed = true;
    if (this.at.pres !== null) this.at = { ...this.at, among: this.living(this.at.pres) };
  }

  /** The slide whose row is LIVE: the one up, while it is still in its presentation. */
  liveRow(): string | null {
    const slide = this.up.slide && this.slideNow(this.at);
    return slide && !slide.gone ? slide.id : null;
  }
}

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
