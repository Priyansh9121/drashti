import { beforeEach, describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import { EngineMirror } from '../../../shared/engine/mirror';
import type { SlideLayer } from '../../../shared/engine/state';
import { savedFrom } from '../../recovery/live-state';
import { MemoryPlaylistSource, type PlayItem } from './playlist-source';
import { ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * A presentation imported again while it is up (alpha.31; tests/e2e/import/kirtan-bundles.spec.ts): nobody pressed anything, so
 * the hall stays exactly as it is until the next press. Up next names the new slides at once, and Next, Back and Oops go
 * on from the right place in them. An edit in Drashti's own editor (refreshLive) goes on changing the slide up at once.
 */

const slides = (names: string, words: string) => names.split('').map((n) => textSlide(n, `${words} ${n}`));
const wordsOf = (layer: SlideLayer | null | undefined) => {
  const el = layer?.slide.elements[0];
  return el?.kind === 'text' ? el.text : null;
};
const goLive = (slideIndex: number): EngineCommand => ({
  type: 'goLive',
  presentationId: 'p',
  slideIndex,
  playlist: { playlistId: 'pl', itemId: 'i-p' },
});
const rows: PlayItem[] = [
  { id: 'i-p', kind: 'presentation', presentationId: 'p', arrangementId: undefined },
  { id: 'i-s', kind: 'media', mediaId: 'm-s', media: 'audio', label: 'sound' },
  { id: 'i-pic', kind: 'media', mediaId: 'm-pic', media: 'image', label: 'picture' },
];

let source: MemorySlideSource;
let engine: ShowEngine;
let playlists: MemoryPlaylistSource;
let clock: number;
/** What moves the slide up on by itself, waiting. */
let waiting: (() => void) | null;

const press = (...commands: (EngineCommand | EngineCommand['type'])[]) => {
  for (const c of commands) engine.dispatch(typeof c === 'string' ? ({ type: c } as EngineCommand) : c);
};
const hall = () => wordsOf(engine.current.layers.slide);
const upNext = () => {
  const { next } = engine.current;
  return next?.kind === 'slide'
    ? wordsOf(next as unknown as SlideLayer)
    : (next as { mediaId?: string }).mediaId;
};
/** Written anew by an import, then the import over (index.ts onWrote and onFinished). */
const imported = (names: string, autoAdvance?: (number | null)[], words = 'new') => {
  source.set('p', slides(names, words), [], autoAdvance ? { autoAdvance } : {});
  engine.refreshAfterImport('p');
  engine.refreshVideoCaptions();
  engine.refreshFiles();
  engine.refreshNext();
};
/** Everything up, what is live and what counts, but for the slide's number, which follows its place. */
const up = () => {
  const { layers, timers, autoAdvance, blackout, wallpaper } = engine.current;
  return {
    layers: { ...layers, slide: layers.slide && { ...layers.slide, slideIndex: 0 } },
    timers,
    autoAdvance,
    blackout,
    wallpaper,
  };
};

const start = (autoAdvance?: (number | null)[], names = 'ABCD', onFault?: (step: string) => void) => {
  source.set('p', slides(names, 'old'), [], autoAdvance ? { autoAdvance } : {});
  engine = new ShowEngine(source, new RecordingTransport(), () => (clock += 10), playlists, {
    schedule: (_ms, go) => {
      waiting = go;
      return () => {
        waiting = null;
      };
    },
    ...(onFault ? { onFault } : {}),
  });
};

beforeEach(() => {
  source = new MemorySlideSource();
  playlists = new MemoryPlaylistSource();
  playlists.set('pl', rows);
  clock = 1000;
  waiting = null;
  start();
});

describe('a presentation imported again while it is up', () => {
  it('its slide in it still: the hall and LIVE are untouched, Up next is the new one, and presses bring the new words', () => {
    press(goLive(1));
    const { live, layers } = engine.current;
    imported('ABCD');
    expect(engine.current.live).toBe(live);
    expect(engine.current.layers).toBe(layers);
    expect(upNext()).toBe('new C');
    press('next');
    expect(hall()).toBe('new C');
    press('back');
    expect(hall()).toBe('new B');
  });

  it('its slide at another place in it: only its number follows, and Next and Back go on from there', () => {
    press(goLive(1));
    const before = up();
    imported('XYABCD');
    expect(up()).toEqual(before);
    expect(engine.current.live).toMatchObject({ slideIndex: 3, slideCount: 6 });
    expect(engine.current.layers.slide?.slideIndex).toBe(3);
    expect(upNext()).toBe('new C');
    press({ type: 'previous' });
    expect(hall()).toBe('new A');
  });

  it('its slide gone from it: up still, and Next is the one that came after it', () => {
    press(goLive(1));
    const before = up();
    imported('ACD');
    expect(up()).toEqual(before);
    expect(upNext()).toBe('new C');
    press('next');
    expect(hall()).toBe('new C');
    // Every slide another: on from its number.
    imported('VWXYZ');
    expect([hall(), upNext()]).toEqual(['new C', 'new X']);
  });

  it('up under a sound’s row: the hall keeps its words, and Next goes on from the sound', () => {
    press(goLive(3), 'next');
    expect(engine.current.live).toMatchObject({ presentationId: null, playlist: { itemId: 'i-s' } });
    const { live, layers } = engine.current;
    imported('ABCD');
    expect(engine.current.live).toBe(live);
    expect(engine.current.layers).toBe(layers);
    expect([hall(), upNext()]).toEqual(['old D', 'm-pic']);
    press('back');
    expect(hall()).toBe('new D');
  });

  it('under a sound’s row with the library failing: the slide’s place alone is not known, and nothing else is lost', () => {
    const said: string[] = [];
    start(undefined, 'ABCD', (step) => said.push(step));
    press(goLive(3), 'next');
    source.order = () => {
      throw new Error('the library does not answer');
    };
    expect(engine.slideAt()).toEqual({});
    expect(said).toEqual(['reading the place of the slide up']);
  });

  it('nothing else puts the new words up by itself: other changes, black, a window or a node that comes in', () => {
    press(goLive(1));
    imported('ABCD');
    playlists.set('pl', [...rows].reverse());
    engine.reorderLive();
    engine.refreshNext();
    press('toggleBlackout', 'toggleBlackout', { type: 'setWallpaper', on: true }, 'toggleWallpaper');
    expect(hall()).toBe('old B');
    const node = new EngineMirror();
    node.apply(engine.snapshot());
    expect(wordsOf(node.state?.layers.slide)).toBe('old B');
    // Its own row pressed is a press; and an edit in the editor shows at once, as ever.
    press(goLive(1));
    expect(hall()).toBe('new B');
    source.set('p', slides('ABCD', 'mended'));
    engine.refreshLive('p');
    expect(hall()).toBe('mended B');
  });

  it('Oops, and Put it back, are presses: they bring the new words', () => {
    press(goLive(1), goLive(2));
    imported('ABCD');
    press('oops');
    expect(hall()).toBe('new B');
    start();
    press(goLive(1));
    imported('ABCD');
    press('clearAll', 'putBack');
    expect(hall()).toBe('new B');
  });

  it('after a crash the slide comes back from the library, so with the new words', () => {
    press(goLive(1));
    imported('ABCD');
    const saved = savedFrom(engine.current, engine.session, undefined, 0, engine.slideAt());
    start();
    source.set('p', slides('ABCD', 'new'));
    engine.restore(saved);
    expect(hall()).toBe('new B');
  });

  it('how long it stays is as it was: an import starts no count, stops none and changes none', () => {
    press(goLive(1));
    imported('ABCD', [5000, 5000, 5000, 5000]);
    expect(engine.current.autoAdvance).toBeNull();
    expect(waiting).toBeNull();
    press('next');
    expect(engine.current.autoAdvance).toMatchObject({ durationMs: 5000 });
    // The last one, standing: one put in after it does not send it on.
    start([5000, 5000, 5000, 5000]);
    press(goLive(3));
    imported('ABCDE', [5000, 5000, 5000, 5000, 5000]);
    expect(engine.current.autoAdvance).toBeNull();
    // Counting: to the end of its own time, through two imports, and on into the new slides.
    start([5000, 5000, 5000, 5000]);
    press(goLive(1));
    const { autoAdvance } = engine.current;
    expect(autoAdvance).toMatchObject({ durationMs: 5000 });
    imported('ABCD', [null, null, null, null]);
    imported('ACD', [9000, 9000, 9000]);
    expect(engine.current.autoAdvance).toEqual(autoAdvance);
    waiting?.();
    expect(hall()).toBe('new C');
    expect(engine.current.autoAdvance).toMatchObject({ durationMs: 9000 });
  });

  it('its words as they were in it: come back to by a press, it moves on by itself as any slide does', () => {
    const five = [5000, 5000, 5000, 5000, 5000];
    for (const back of ['oops', 'back', goLive(3)] as const) {
      // Counting when the import came; and the last one, that stood still, with one after it now.
      for (const [was, now] of [
        ['ABCDE', 'ABCDE'],
        ['ABCD', 'ABCDE'],
      ] as const) {
        start(five, was);
        press(goLive(3));
        imported(now, five, 'old');
        press('nextItem');
        expect(engine.current.autoAdvance).toBeNull();
        press(back);
        expect([hall(), upNext()]).toEqual(['old D', 'old E']);
        expect(engine.current.autoAdvance, `${JSON.stringify(back)} ${was}`).toMatchObject({
          durationMs: 5000,
        });
        waiting?.();
        expect(hall()).toBe('old E');
      }
    }
  });

  it('taken out by it, and its presentation edited after that: it counts as after any edit', () => {
    start([5000, 5000, 5000, 5000]);
    press(goLive(3));
    imported('ABCE', [5000, 5000, 5000, 5000], 'old');
    expect(engine.current.autoAdvance).toBeNull();
    source.set('p', slides('ABCE', 'mended'), [], { autoAdvance: [5000, 5000, 5000, 5000] });
    engine.refreshLive('p');
    expect(engine.current.autoAdvance).toMatchObject({ durationMs: 5000 });
  });
});
