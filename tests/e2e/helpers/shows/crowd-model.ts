import type { PlayItem } from '../../../../src/main/engine/show/playlist-source';

/*
 * A small show of the manual's words (docs/manual/live.md, keys.md, phones.md), never the engine's own code: what is in
 * the hall, where the show is, what Next will put up, and what Back, Oops and Put it back bring (alpha.31, the hard
 * testing's field "crowd"). The engine is checked against it, order after order, in src/main/engine/show/crowd.test.ts, and
 * the real window with several helpers pressing at once in hard-crowd.strict.ts.
 */

/** A slide or a playlist's row as the model has it: deleted, it keeps the place it left. */
export interface Entry {
  id: string;
  gone: boolean;
  /** Its presentation replaced since: the slide of the new version in its place. */
  now?: Entry;
  /** One place of an order of its own ("pres@order"): the presentation's slide it plays, a chorus's several times. */
  of?: Slide;
}
export interface Slide extends Entry {
  words: string;
  /** A deck's slide: the clicks Next goes through before the next slide. */
  clicks?: number;
  /** Its own sound, that starts with it. */
  own?: string;
}
/** Deleted, or taken out of its order. */
export const isGone = (e: Entry): boolean => e.gone || e.of?.gone === true;
/** The presentation an order is of. */
export const presOf = (order: string): string => order.split('@')[0] ?? order;
export interface Row extends Entry {
  item: PlayItem | null;
}
export interface Up {
  slide: { pres: string; id: string; words: string; clicks?: number | undefined } | null;
  picture: string | null;
  /** A sound's row played, or an audio playlist's track: it plays with what is up, and the picture stays. */
  sound?: string | undefined;
  /** What that sound is: an audio playlist's track, or a slide's own, which the next one's own takes the place of. */
  from?: 'music' | 'slide' | undefined;
  /** Which start of the music it is: started again, it is not the one before. */
  run?: number;
  /** A slide's own sound over the operator's, which plays on. */
  over?: string | undefined;
}
export interface At {
  row: Row | null;
  pres: string | null;
  slide: Slide | null;
  /** How many of its clicks have been pressed. */
  step?: number | undefined;
  /** The order's slides when the show was last there. */
  among?: readonly Slide[];
}
type Cover = 'blackout' | 'wallpaper' | null;

/** What a press puts up, and where the show is then; `heard`: a sound alone, which no cover hides. */
interface To {
  up: Up;
  at: At;
  heard?: boolean;
}

/** A small show of the manual's words. A change of the library never moves the hall but for the words of what is up. */
export class Model {
  /** Each presentation's slides, and, as "pres@order", those of an order of its own a row plays. */
  readonly pres = new Map<string, Slide[]>();
  rows: Row[] = [];
  up: Up = { slide: null, picture: null };
  at: At = { row: null, pres: null, slide: null };
  cover: Cover = null;
  /** Before each of the last 20 changes, and the cover it left. */
  oops: { up: Up; at: At; cover: Cover; left: Cover; music?: true }[] = [];
  /** Before each Next, while nothing but Back and Next has happened since; and whether others changed its slides since. */
  nexts: { up: Up; at: At; changed?: boolean }[] = [];
  cleared: { up: Up; cover: Cover } | null = null;
  /** The last press brought back what was there (never set back here): its sounds may have run out since. */
  restored = false;
  private runs = 0;
  /** Each slide put up, by its id. */
  private readonly known = new Map<string, Slide>();

  /** The next entry (1) or the one before (-1) that is still there. */
  beside<T extends Entry>(list: readonly T[], from: T, delta: 1 | -1): T | null {
    for (let i = list.indexOf(from) + delta; i >= 0 && i < list.length; i += delta) {
      const entry = list[i];
      if (entry && !isGone(entry)) return entry;
    }
    return null;
  }

  living(pres: string): Slide[] {
    return (this.pres.get(pres) ?? []).filter((s) => !isGone(s));
  }

  private slideNow(at: At): Slide | null {
    let slide = at.slide;
    while (slide?.now) slide = slide.now as Slide;
    return slide;
  }

  private to(row: Row | null, pres: string, slide: Slide, step = 0): { up: Up; at: At } {
    this.known.set(slide.id, slide.of ?? slide);
    const { own } = slide.of ?? slide;
    const operators = this.up.sound !== undefined && this.up.from !== 'slide';
    return {
      up: {
        ...this.up,
        ...(own === undefined ? {} : operators ? { over: own } : { sound: own, from: 'slide' as const }),
        slide: { pres: presOf(pres), id: slide.id, words: (slide.of ?? slide).words, clicks: slide.clicks },
      },
      at: { row, pres, slide, step, among: this.living(pres) },
    };
  }

  private start(row: Row, last: boolean): To | null {
    if (!row.item) return null;
    if (row.item.kind === 'media') {
      const { media, mediaId } = row.item;
      const up =
        media === 'audio'
          ? { ...this.up, sound: mediaId, from: undefined }
          : { ...this.up, slide: null, picture: mediaId };
      const step = up.slide ? this.at.step : undefined;
      return {
        up,
        at: { row, pres: null, slide: null, step },
        heard: media === 'audio',
      };
    }
    const order = this.orderOf(row);
    const slide = order === null ? undefined : this.living(order).at(last ? -1 : 0);
    return order !== null && slide ? this.to(row, order, slide, last ? (slide.clicks ?? 0) : 0) : null;
  }

  /** The order a row plays: its presentation's, or its own. */
  orderOf({ item }: Row): string | null {
    if (item?.kind !== 'presentation') return null;
    return item.arrangementId ? `${item.presentationId}@${item.arrangementId}` : item.presentationId;
  }

  /** What the next row that can play (or the one before) puts up. */
  row(delta: 1 | -1, last: boolean): To | null {
    for (let row = this.at.row; row;) {
      row = this.beside(this.rows, row, delta);
      const started = row && this.start(row, last);
      if (started) return started;
    }
    return null;
  }

  /** What Next (1) puts up, or the slide before (-1): along the presentation, then on into the playlist's rows. */
  step(delta: 1 | -1, within = false): To | null {
    // A deck's slide up: through its clicks first, or back through them.
    const step = (this.at.step ?? 0) + delta;
    if (this.up.slide && this.at.pres !== null && step >= 0 && step <= (this.up.slide.clicks ?? 0))
      return { up: this.up, at: { ...this.at, step } };
    const slide = this.slideNow(this.at);
    if (slide && this.at.pres !== null) {
      const next = this.beside(this.pres.get(this.at.pres) ?? [], slide, delta);
      if (next) return this.to(this.at.row, this.at.pres, next, delta < 0 ? (next.clicks ?? 0) : 0);
    }
    return within ? null : this.row(delta, delta < 0);
  }

  /** What Next will show, named as Up next names it: a deck's slide with the click it will be at. */
  promised(): string | null {
    const next = this.step(1);
    // A sound's row, by the sound.
    if (next?.at.pres === null && next.up.sound !== undefined && next.at.row?.item?.kind === 'media')
      return next.at.row.item.mediaId;
    const click = next?.up.slide?.clicks === undefined ? '' : ` click ${String(next.at.step)}`;
    return next ? (next.up.slide ? `${next.up.slide.id}${click}` : next.up.picture) : null;
  }

  change(to: To, how: 'next' | 'back' | 'put' | 'pressed' | 'clear' | 'putBack'): void {
    const was = { up: this.up, at: this.at, cover: this.cover };
    // A press on the deck's slide up, or on its new version, never starts it again.
    // Nor does coming back to it from a sound's row, by any press: it is up still.
    const same =
      was.at.pres === null ? to.at.slide?.id === was.up.slide?.id : to.at.slide === this.slideNow(was.at);
    if (
      (how === 'pressed' || (was.at.pres === null && how !== 'back')) &&
      was.up.slide &&
      to.at.slide &&
      same
    )
      to.at.step = Math.min(was.at.step ?? 0, to.up.slide?.clicks ?? 0);
    // What is up already, put up again: only seen again. (Put it back is a change of its own, whatever it brings.)
    if (
      how !== 'putBack' &&
      JSON.stringify([to.up, to.at.row?.id]) === JSON.stringify([was.up, was.at.row?.id]) &&
      to.at.slide === was.at.slide &&
      to.at.step === was.at.step
    ) {
      if (how === 'clear' || to.heard || this.cover === null) return;
      // Its cover taken off is the operator's change all the same: Oops puts it back on, with what was under it (alpha.31;
      // the manual's Black-out and Wallpaper, 4). Back and Put it back keep what they had: nothing else moved.
      this.cover = null;
      this.oops = [...this.oops, { ...was, left: null }].slice(-20);
      return;
    }
    this.up = to.up;
    this.at = to.at;
    // Putting anything up takes either cover off, so it is seen.
    if (how !== 'clear' && !to.heard && (to.up.slide || to.up.picture)) this.cover = null;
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
   * the hall has now (its slide, at its click, its place and its row, and its picture).
   */
  back(
    hall: {
      slide: string | null;
      picture: string | null;
      click: number;
      place: number | null;
      row: string | null;
      sound?: string | null;
      /** In place of `sound`, where one brought back may have run out since: it only tells two right answers apart. */
      heard?: Pick<Up, 'sound' | 'over'>;
      covered?: boolean;
    } | null,
    within = false,
  ): void {
    const was = within ? undefined : this.nexts.at(-1);
    const before = this.step(-1, within);
    // A click of the slide up is undone first, whatever Next did before; but that Next came from a sound's row onto the
    // slide still up, at its click already: that Next is what is undone.
    const fromSound = was?.at.pres === null && was.up.slide?.id === this.up.slide?.id;
    const clicked = this.up.slide !== null && this.at.pres !== null && (this.at.step ?? 0) > 0 && !fromSound;
    // Back from a sound's row takes the sound off alone: the deck's slide that stayed up stays as it is. So does one
    // deleted since, with the words it had last.
    const { slide } = this.up;
    const deleted = slide && was?.changed && !this.living(slide.pres).some((s) => s.id === slide.id);
    const stayed =
      slide?.id === was?.up.slide?.id && ((this.at.pres === null && slide?.clicks !== undefined) || deleted);
    const undone =
      was && !clicked ? { at: was.at, up: { ...this.brought(was.up), ...(stayed ? { slide } : {}) } } : null;
    const came = (to: To) => {
      // Of a chorus's places, which one.
      const place = to.at.pres === null ? -1 : this.living(to.at.pres).findIndex((s) => s === to.at.slide);
      return (
        (to.up.slide?.id ?? null) === hall?.slide &&
        to.up.picture === hall.picture &&
        (hall.sound === undefined || (to.up.sound ?? null) === hall.sound) &&
        (to.up.slide ? (to.at.step ?? 0) : 0) === hall.click &&
        (place < 0 || place === hall.place) &&
        (!to.at.row || to.at.row.id === hall.row)
      );
    };
    // The row before is a sound's, and is where that Next came from: undone, a cover comes off; gone to, it is heard alone.
    const seen = undone?.up.slide ?? undone?.up.picture;
    const gone = was?.changed && seen && before?.heard && came(before) && hall?.covered;
    const heardIn = (to: To) => to.up.sound === hall?.heard?.sound && to.up.over === hall?.heard?.over;
    const rather = hall?.heard && undone && before && came(before) && heardIn(before) && !heardIn(undone);
    if (undone && !gone && (!was?.changed || (came(undone) && !rather))) {
      this.restored = true;
      this.change(undone, 'back');
    } else if (before) {
      const click = clicked && was?.at.slide === this.at.slide;
      // That Next undone, a slide's own sound over the music is as it was then; others there meanwhile, or as it is.
      const over = click && this.up.from === 'music' ? this.brought(was.up).over : before.up.over;
      if (!was?.changed || over === hall?.heard?.over) before.up = { ...before.up, over };
      this.change(before, click ? 'back' : 'put');
    }
  }

  nextRow(delta: 1 | -1): void {
    const to = this.row(delta, false);
    if (to) this.change(to, delta > 0 ? 'next' : 'put');
  }

  /** A slide's row: that slide, or none once it is gone; without its id, the one at its number. */
  press(pres: string, id: string, index: number, row: Row | null): void {
    const list = this.living(pres);
    // Of a chorus's rows, the nearest to the number pressed.
    const [slide] =
      id === ''
        ? list.slice(index, index + 1)
        : list
            .filter((s) => s.id === id)
            .sort((x, y) => Math.abs(list.indexOf(x) - index) - Math.abs(list.indexOf(y) - index));
    if (slide) this.change(this.to(row && !row.gone ? row : null, pres, slide), 'pressed');
  }

  pressRow(row: Row): void {
    const to = row.gone ? null : this.start(row, false);
    // A sound pressed while slides are up plays with them, and Next goes on with them.
    const stays = to?.at.pres === null && to.up.slide !== null && this.at.pres !== null;
    if (to) this.change(stays ? { ...to, at: { ...this.at } } : to, 'pressed');
  }

  /** What was up, with the words its slide has now. */
  private fresh(up: Up): Up {
    const { slide } = up;
    const now = slide && this.living(slide.pres).find((s) => s.id === slide.id);
    return slide && now ? { ...up, slide: { ...slide, words: now.words } } : up;
  }

  /** It brought back: music on now plays on, started since or not, and that slide's own sound is over it. */
  private brought(was: Up): Up {
    const up = this.fresh(was);
    const { sound, from, run } = this.up;
    return from === 'music'
      ? { ...up, sound, from, run, over: up.from === 'slide' ? up.sound : up.over }
      : up;
  }

  /** An audio playlist started, over whatever is up: Oops takes it off again, and what Back and Put it back do stays. */
  startMusic(track: string): void {
    this.oops = [...this.oops, { up: this.up, at: this.at, cover: this.cover, left: this.cover, music: true as const }].slice(-20); // prettier-ignore
    this.up = { ...this.up, sound: track, from: 'music', run: (this.runs += 1) };
  }

  /** What Oops still has: music over by itself is passed over. */
  oopsLeft(): Model['oops'] {
    const left = [...this.oops];
    while (left.at(-1)?.music && this.up.from !== 'music') left.pop();
    return left;
  }

  takeBack(): void {
    this.oops = this.oopsLeft();
    const was = this.oops.pop();
    this.restored ||= was !== undefined;
    if (!was || was.music) return;
    this.up = this.brought(was.up);
    this.at = was.at;
    const seen = Boolean(this.up.slide ?? this.up.picture);
    // A cover the change took off is on again; one put on since comes off, so what comes back is seen.
    if (was.cover === null) this.cover = seen ? null : this.cover;
    else this.cover = was.left === null || this.cover === was.cover ? was.cover : seen ? null : this.cover;
    this.nexts = [];
    this.cleared = null;
  }

  clearAll(): void {
    if (!this.up.slide && !this.up.picture && !this.up.sound) return;
    const cleared = { up: this.up, cover: this.cover };
    this.change({ up: { slide: null, picture: null }, at: this.at }, 'clear');
    this.cleared = cleared;
  }

  putBack(): void {
    if (!this.cleared) return;
    this.restored = true;
    const { up, cover } = this.cleared;
    const now = this.cover;
    this.change({ up: this.brought(up), at: this.at }, 'putBack');
    // Under Black-out or the Wallpaper if that one is still on; a sound alone is under neither.
    this.cover = !up.slide && !up.picture ? now : cover !== null && now === cover ? cover : null;
    const last = this.oops.at(-1);
    if (last) last.left = this.cover;
  }

  coverPressed(cover: 'blackout' | 'wallpaper'): void {
    this.cover = this.cover === cover ? null : cover;
  }

  /**
   * The words up are the library's words (a slide deleted since keeps those it had); written anew by an import, they
   * wait for the next press.
   */
  libraryChanged(pres: string | null, imported = false): void {
    if (pres === this.up.slide?.pres && !imported) this.up = this.fresh(this.up);
    for (const next of this.nexts)
      if (
        pres === null ||
        // The slide up under a sound's row too.
        [next.at.pres, this.at.pres, this.up.slide?.pres].some((at) => at && presOf(at) === pres)
      )
        next.changed = true;
    if (this.at.pres !== null) this.at = { ...this.at, among: this.living(this.at.pres) };
    // What Oops and Back bring back was there too: put in beside it while it was, a slide has its side of it for good.
    for (const was of [...this.oops, ...this.nexts])
      if (was.at.pres !== null && was.at.slide && !isGone(was.at.slide))
        was.at = { ...was.at, among: this.living(was.at.pres) };
  }

  /** The slide whose row is LIVE, and which row: the one up, while it is still in the order it is played in. */
  liveRow(): [string, number] | null {
    const slide = this.up.slide && this.slideNow(this.at);
    return slide && !isGone(slide) && this.at.pres !== null
      ? [slide.id, this.living(this.at.pres).indexOf(slide)]
      : null;
  }

  /**
   * Stopped unexpectedly and started again: what was on the screens is back as it is now, and Next goes on from it; a
   * slide deleted or replaced since is not. A chorus whose own place was taken out is, and Next goes on from there still.
   * Nothing before the stop can be taken back.
   */
  restart(): void {
    const row = this.at.row && !this.at.row.gone ? this.at.row : null;
    const { step } = this.at;
    if (this.at.pres === null && this.up.slide) {
      const under = this.up.slide;
      // A sound's row live over a slide: both are back, and the show is at the sound still.
      if (row) {
        const there = this.living(under.pres).some((s) => s.id === under.id);
        this.up = there ? this.fresh(this.up) : { ...this.up, slide: null };
        this.at = { row, pres: null, slide: null, step: there ? step : undefined };
        this.forget();
        return;
      }
      // That row taken out of the playlist too: at the slide.
      this.at = { row, pres: under.pres, slide: this.known.get(under.id) ?? null, step };
    }
    // Imported again while it was up, the one at its place now is another.
    let slide = this.up.slide?.id === this.at.slide?.id ? this.at.slide : null;
    const { pres } = this.at;
    const was = this.slideNow(this.at);
    if (slide?.of && slide.gone && pres !== null) {
      const { of } = slide;
      const all = this.pres.get(pres) ?? [];
      const living = this.living(pres);
      const there = living[all.slice(0, all.indexOf(slide)).filter((s) => !isGone(s)).length];
      if (there?.of === of) slide = there;
      else if (living.some((s) => s.of === of)) {
        this.up = this.fresh(this.up);
        this.at = { ...this.at, among: living };
        this.forget();
        return;
      }
    }
    // Cleared before the stop: nothing goes up by itself, and Next goes on from where the show was, as with no stop.
    if (pres !== null && !this.up.slide && was) {
      this.at = { row, pres, slide: was, among: this.living(pres) };
      this.forget();
      return;
    }
    this.at = { row: null, pres: null, slide: null };
    if (slide && !isGone(slide) && pres !== null) {
      const { up, at } = this.to(row, pres, slide, Math.min(step ?? 0, slide.clicks ?? 0));
      // What was heard goes on: its own sound does not start again.
      this.up = { ...this.up, slide: up.slide };
      this.at = at;
    } else {
      if (this.up.slide === null && row?.item?.kind === 'media') this.at = { row, pres: null, slide: null };
      // Not there any more: nothing goes up by itself, and Next goes on from the place it left, with the slide of a new
      // version that has its number now, which nobody has seen; deleted as well and put back by Undo, with that one.
      const left = was && this.up.slide ? this.pres.get(pres ?? '') : undefined;
      if (left && was && pres !== null) {
        let place = was;
        if (!isGone(was) || was.id !== this.up.slide?.id)
          left.splice(left.indexOf(was), 0, (place = { id: 'left', words: '', gone: true }));
        this.at = { row, pres, slide: place, among: this.living(pres) };
      }
      this.up = { ...this.up, slide: null };
    }
    this.forget();
  }

  private forget(): void {
    this.oops = [];
    this.nexts = [];
    this.cleared = null;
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
