import { expect, it } from 'vitest';
import {
  drawnKeyOf,
  drawnOver,
  isDrawn,
  NO_SLOTS,
  type Slot,
  type SlotEvent,
  slotKey,
  slotsReducer,
} from '../../../renderer/src/render/wallpaper/background-slots';
import { CuedStartKeeper } from '../../../renderer/src/render/video/start/cued-start';
import type { EngineCommand } from '../../../shared/engine/commands';
import type { EngineState } from '../../../shared/engine/state';
import type { VideoCue } from '../../../shared/video-and-sound/video-cue';
import { mulberry32 } from '../../../../tests/e2e/helpers/shows/crowd-model';
import { MemoryPlaylistSource } from './playlist-source';
import { ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * One hall screen's background behind random presses (alpha.33): the real engine, the real scene kept until a Go's moment
 * and the real slots, with every picture and video taking its own time to load, and some that never do. However the
 * presses fall, and if the page is reloaded among them, the hall comes to rest on what the engine has live, and is
 * never blank while the next one loads. The same presses at every run.
 */

const SHOWS = 500;
const PRESSES_EACH = 40;
const LENGTHS: Record<string, number> = { a: 30_000, b: 9_000, c: 2_000 };

/** Time for the engine and the page alike: what waits, run in its order. */
class Time {
  now = 1_000_000;
  private jobs: { at: number; run: () => void }[] = [];

  later(ms: number, run: () => void): () => void {
    const job = { at: this.now + Math.max(0, ms), run };
    this.jobs.push(job);
    return () => {
      this.jobs = this.jobs.filter((j) => j !== job);
    };
  }

  pass(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const [due] = this.jobs.filter((j) => j.at <= end).sort((x, y) => x.at - y.at);
      if (!due) break;
      this.jobs = this.jobs.filter((j) => j !== due);
      this.now = Math.max(this.now, due.at);
      due.run();
    }
    this.now = end;
  }
}

/** The page's own work round the slots, as BackgroundMedia.tsx and useCuedStart.ts do it. */
class Hall {
  slots = NO_SLOTS;
  readonly wrong: string[] = [];
  private readonly keeper = new CuedStartKeeper();
  private raw: EngineState | null = null;
  private layer: EngineState['layers']['background'] | undefined = undefined;
  private cue: VideoCue | null | undefined = undefined;
  private pair: EngineState['videoCrossfade'] = null;
  private covered = false;
  private readonly mounted = new Map<string, { presenting: boolean }>();
  private fading: number | null = null;
  private going: string | null = null;
  private closed = false;

  constructor(
    private readonly time: Time,
    private readonly random: () => number,
    /** A page's word on a video it cannot play, or on its cue's first frame. */
    private readonly says: { failed: (slot: Slot) => void; ready: (cueId: string) => void },
  ) {}

  follow(raw: EngineState): void {
    if (this.closed) return;
    const start = raw.videoStart;
    if (start && start !== this.raw?.videoStart && this.time.now < start.at)
      this.time.later(start.at - this.time.now, () => {
        if (this.raw) this.follow(this.raw);
      });
    this.raw = raw;
    const state = this.keeper.at(raw, this.time.now) ?? raw;
    const layer = state.layers.background;
    const pair = state.videoCrossfade ?? null;
    const cue = state.videoCue && !state.videoCue.error ? state.videoCue : null;
    const covered = state.blackout || state.wallpaper;
    const hidden = this.covered || covered;
    // The page's first word of the show, part-way through a crossfade: it has both videos already.
    if (this.layer === undefined && pair && layer?.kind === 'media') {
      this.layer = layer;
      this.send({ type: 'joinPair', layer, fade: pair });
    }
    if (this.layer !== layer) {
      const joined = this.layer === undefined;
      const had = drawnKeyOf(this.slots);
      this.layer = layer;
      this.send({ type: 'layer', layer, joined, hidden });
      if (had !== null && layer !== null && !hidden && drawnKeyOf(this.slots) === null)
        this.wrong.push('blank as the next one loads');
    }
    const { incoming, shown, leaving } = this.slots;
    const key = cue && slotKey(cue.background);
    const again = !leaving && (!incoming || incoming.cued) && incoming?.key !== key && shown?.key !== key;
    if (this.cue !== cue || (cue && again)) {
      this.cue = cue;
      this.send({ type: 'cue', cue });
    }
    if (this.pair && !pair) this.send({ type: 'pairDone' });
    this.pair = pair;
    this.covered = covered;
  }

  /** The page is gone (reloaded): nothing still on its way reaches it. */
  close(): void {
    this.closed = true;
  }

  private send(event: SlotEvent): void {
    if (this.closed) return;
    const next = slotsReducer(this.slots, event);
    if (next === this.slots) return;
    this.slots = next;
    this.load();
    this.fade();
    this.go();
  }

  private at = (key: string, attempt: number | undefined): Slot | undefined =>
    [this.slots.leaving, this.slots.shown, this.slots.incoming].find(
      (s): s is Slot => s?.key === key && s.attempt === attempt,
    );

  /** Each slot's element: loaded in its own time, or never; a video drawn over what is there until it is presented. */
  private load(): void {
    const { leaving, shown, incoming } = this.slots;
    const slots = [leaving, shown, incoming].filter((s): s is Slot => s !== null);
    const id = ({ key, attempt = 0 }: Slot) => `${key}#${String(attempt)}`;
    for (const gone of this.mounted.keys()) if (!slots.some((s) => id(s) === gone)) this.mounted.delete(gone);
    for (const slot of slots) {
      const { key, attempt } = slot;
      const known = this.mounted.get(id(slot));
      const element = known ?? { presenting: false };
      const still = () => (this.mounted.get(id(slot)) === element ? this.at(key, attempt) : undefined);
      if (!known) {
        this.mounted.set(id(slot), element);
        const slow = this.random();
        this.time.later(slow < 0.7 ? 5 + slow * 60 : slow * 2500, () => {
          const now = still();
          if (!now) return;
          const { layer } = now;
          const video = layer.kind === 'media' && layer.media === 'video';
          if (video && this.random() < 0.05) {
            this.send({ type: 'failed', key });
            this.says.failed(now);
            return;
          }
          this.send(video && !now.cued ? { type: 'loaded', key } : { type: 'ready', key, at: this.time.now });
          if (now.cued && layer.kind === 'media' && layer.cueId) this.says.ready(layer.cueId);
        });
      }
      const seen = (slot !== incoming && isDrawn(slot)) || drawnOver(this.slots, slot);
      if (slot.state !== 'loaded' || !seen || element.presenting) continue;
      element.presenting = true;
      this.time.later(16 + this.random() * 30, () => {
        element.presenting = false;
        if (still()) this.send({ type: 'ready', key, at: this.time.now });
      });
    }
  }

  private fade(): void {
    const { fade } = this.slots;
    if (fade?.start === this.fading) return;
    this.fading = fade?.start ?? null;
    if (!fade) return;
    const frame = () => {
      if (this.slots.fade?.start !== fade.start) return;
      const over = this.pair
        ? this.pair.pausedAt === undefined && this.time.now >= this.pair.at + this.pair.durationMs
        : this.time.now >= fade.start + fade.ms;
      if (over) this.send({ type: 'faded', start: fade.start });
      else this.time.later(50, frame);
    };
    frame();
  }

  private go(): void {
    const { incoming } = this.slots;
    const layer = incoming?.layer;
    const waits = incoming?.state === 'ready' && !incoming.cued && layer?.kind === 'media' && layer.cueId;
    const at = waits ? (layer.seek?.at ?? layer.startedAt) : 0;
    const going = waits ? `${incoming.key}@${String(at)}` : null;
    if (going === this.going) return;
    this.going = going;
    if (!incoming || going === null) return;
    this.time.later(at - this.time.now, () => {
      if (this.going === going)
        this.send({ type: 'activate', key: incoming.key, at: this.time.now, fade: this.pair });
    });
  }
}

const row = (itemId: string): EngineCommand => ({ type: 'playItem', playlistId: 'pl', itemId });
const PRESSES: Record<string, EngineCommand | ((s: EngineState) => EngineCommand)> = {
  next: { type: 'next' },
  back: { type: 'back' },
  oops: { type: 'oops' },
  'row a': row('a'),
  'row b': row('b'),
  'row c': row('c'),
  'row picture': row('pic'),
  'row words': row('words'),
  camera: { type: 'toggleInput', inputId: 'cam' },
  'black-out': { type: 'toggleBlackout' },
  wallpaper: { type: 'toggleWallpaper' },
  'clear all': { type: 'clearAll' },
  'put it back': { type: 'putBack' },
  'clear background': { type: 'clearLayer', layer: 'background' },
  'cue a': { type: 'cueVideo', mediaId: 'a' },
  'cue c': { type: 'cueVideo', mediaId: 'c' },
  go: (s) => ({ type: 'goVideoCue', cueId: s.videoCue?.id ?? 'none' }),
  'go too': (s) => ({ type: 'goVideoCue', cueId: s.videoCue?.id ?? 'none' }),
};
const NAMES = Object.keys(PRESSES);

it('whatever is pressed, however long each takes to load: the hall ends on what is live, never blank on the way', () => {
  const broken: string[] = [];
  for (let seed = 1; seed <= SHOWS; seed++) {
    const random = mulberry32(seed);
    const time = new Time();
    const slides = new MemorySlideSource();
    slides.set('words', [textSlide('w1', 'One'), textSlide('w2', 'Two')]);
    const lists = new MemoryPlaylistSource();
    const video = (id: string) =>
      ({ id, kind: 'media', mediaId: id, media: 'video', label: id, whenEnds: 'next' }) as const;
    lists.set('pl', [
      video('a'),
      video('b'),
      { id: 'words', kind: 'presentation', presentationId: 'words', arrangementId: undefined },
      { id: 'pic', kind: 'media', mediaId: 'pic', media: 'image', label: 'pic' },
      video('c'),
    ]);
    const engine = new ShowEngine(
      slides,
      new RecordingTransport(),
      () => time.now,
      { items: (id) => lists.items(id), crossfadeMs: () => (seed % 2 === 0 ? 3000 : 0) },
      {
        mediaKind: (id) => (id === 'pic' ? 'image' : 'video'),
        mediaLength: (id) => LENGTHS[id] ?? null,
        videoInput: (id) => ({ id, name: 'Placeholder camera', device: id, fit: 'fit' }),
        videoCueParticipants: () => ['hall'],
        schedule: (ms, run) => time.later(ms, run),
      },
    );
    const opened = () =>
      new Hall(time, random, {
        ready: (cueId) => engine.reportVideoCue(cueId, 'hall', true),
        failed: ({ layer, cued }) => {
          if (layer.kind !== 'media') return;
          if (layer.cueId) engine.reportVideoCue(layer.cueId, 'hall', false);
          // Main takes one that was up off a moment later (index.ts, IPC.media.cannotPlay).
          if (!cued) time.later(400, () => engine.cannotPlay(layer.mediaId, layer.startedAt));
        },
      });
    let hall = opened();
    hall.follow(engine.current);
    engine.onChange((state) => {
      hall.follow(state);
    });
    const trail: string[] = [];
    const wrong: string[] = [];
    for (let i = 0; i < PRESSES_EACH; i++) {
      const name = NAMES[Math.floor(random() * NAMES.length)] ?? 'next';
      const press = PRESSES[name] ?? { type: 'next' };
      const { ok } = engine.dispatch(typeof press === 'function' ? press(engine.current) : press);
      const wait = Math.floor(random() * (random() < 0.7 ? 100 : 6000));
      trail.push(`${name}${ok ? '' : ' (refused)'} +${String(wait)}`);
      time.pass(wait);
      // Now and then the page is reloaded, as after a crash, part-way through whatever it was doing.
      if (random() < 0.04) {
        trail.push('the page reloaded');
        hall.close();
        wrong.push(...hall.wrong);
        hall = opened();
        hall.follow(engine.current);
      }
    }
    // Nothing goes on by itself any more, and everything still loading comes, or fails.
    engine.dispose();
    time.pass(10_000);
    const bg = engine.current.layers.background;
    const live = bg === null || bg.kind === 'color' ? null : slotKey(bg);
    const failed = [hall.slots.incoming, hall.slots.shown].some((s) => s?.state === 'failed');
    if (!failed && !engine.current.videoCrossfade && drawnKeyOf(hall.slots) !== live)
      wrong.push(`at rest on ${String(drawnKeyOf(hall.slots))}, not ${String(live)}`);
    wrong.push(...hall.wrong);
    if (wrong.length > 0)
      broken.push(`show ${String(seed)}: ${wrong.join('; ')} after ${trail.slice(-6).join(', ')}`);
  }
  expect(broken).toEqual([]);
}, 60_000);
