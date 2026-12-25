import { expect, it } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import type { EngineState } from '../../../shared/engine/state';
import { MemoryPlaylistSource } from './playlist-source';
import { ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * A sabha of random presses (alpha.31): a playlist of videos that follow each other, slides, a picture and a sound, with
 * the camera, the covers, the clears, the box, a message and a cued video pressed over it in any order, some of them
 * while a video starts or crossfades, or before its first picture is ready. What holds after every one of them is asked
 * each time. The same presses at every run, so what fails here fails again; the trail says how it came to it.
 */

const SHOWS = 600;
const PRESSES_EACH = 45;
const LENGTHS: Record<string, number> = { a: 30_000, b: 45_000, c: 20_000, box: 15_000, tune: 25_000 };

const row = (id: string) => ({ type: 'playItem', playlistId: 'pl', itemId: id }) as const;
const PRESSES: Record<string, EngineCommand | ((s: EngineState) => EngineCommand)> = {
  next: { type: 'next' },
  back: { type: 'back' },
  'next item': { type: 'nextItem' },
  'previous item': { type: 'previousItem' },
  'row a': row('a'),
  'row b': row('b'),
  'row words': row('words'),
  'row picture': row('pic'),
  'row c': row('c'),
  'row more words': row('more'),
  'row sound': row('tune'),
  camera: { type: 'toggleInput', inputId: 'cam' },
  'another camera': { type: 'toggleInput', inputId: 'cam-2' },
  'black-out': { type: 'toggleBlackout' },
  wallpaper: { type: 'toggleWallpaper' },
  oops: { type: 'oops' },
  'clear all': { type: 'clearAll' },
  'put it back': { type: 'putBack' },
  'clear background': { type: 'clearLayer', layer: 'background' },
  'clear slide': { type: 'clearLayer', layer: 'slide' },
  'clear audio': { type: 'clearLayer', layer: 'audio' },
  'clear messages': { type: 'clearLayer', layer: 'messages' },
  message: { type: 'showMessage', message: { id: 'm', text: 'Placeholder words', seconds: 5 } },
  'box of a video': { type: 'showPip', source: { kind: 'media', mediaId: 'box' } },
  'box of the camera': { type: 'showPip', source: { kind: 'input', inputId: 'cam' } },
  swap: { type: 'swapPip' },
  'box off': { type: 'hidePip' },
  pause: { type: 'pausePlaying', playing: { layer: 'background' } },
  play: { type: 'resumePlaying', playing: { layer: 'background' } },
  cue: { type: 'cueVideo', mediaId: 'b', playlist: { playlistId: 'pl', itemId: 'b' } },
  go: (s) => ({ type: 'goVideoCue', cueId: s.videoCue?.id ?? 'none' }),
};
const NAMES = Object.keys(PRESSES);

/** The same numbers from 0 to 1 for the same seed. */
function numbers(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function show(crossfadeMs: number) {
  let clock = 1_000_000;
  let jobs: { at: number; run: () => void }[] = [];
  const slides = new MemorySlideSource();
  slides.set('words', [textSlide('w1', 'One'), textSlide('w2', 'Two'), textSlide('w3', 'Three')]);
  slides.set('more', [textSlide('m1', 'One'), textSlide('m2', 'Two')]);
  const lists = new MemoryPlaylistSource();
  const video = (id: string) =>
    ({
      id,
      kind: 'media',
      mediaId: id,
      media: 'video',
      label: `Placeholder ${id}`,
      whenEnds: 'next',
    }) as const;
  lists.set('pl', [
    video('a'),
    video('b'),
    { id: 'words', kind: 'presentation', presentationId: 'words', arrangementId: undefined },
    { id: 'pic', kind: 'media', mediaId: 'pic', media: 'image', label: 'Placeholder picture' },
    video('c'),
    { id: 'tune', kind: 'media', mediaId: 'tune', media: 'audio', label: 'Placeholder sound' },
    { id: 'more', kind: 'presentation', presentationId: 'more', arrangementId: undefined },
  ]);
  const engine = new ShowEngine(
    slides,
    new RecordingTransport(),
    () => clock,
    { items: (id) => lists.items(id), repeatAll: () => false, crossfadeMs: () => crossfadeMs },
    {
      mediaKind: (id) => (id === 'pic' ? 'image' : id === 'tune' ? 'audio' : 'video'),
      mediaLength: (id) => LENGTHS[id] ?? null,
      videoInput: (id) => ({ id, name: 'Placeholder camera', device: id, fit: 'fit' }),
      videoCueParticipants: () => ['hall'],
      schedule: (delay, run) => {
        const job = { at: clock + delay, run };
        jobs.push(job);
        return () => {
          jobs = jobs.filter((j) => j !== job);
        };
      },
    },
  );
  /** Time goes on; the hall's page has a cued video's first picture at once when `prompt`, or not in that time. */
  const elapse = (ms: number, prompt = true) => {
    const end = clock + ms;
    for (;;) {
      const cue = engine.current.videoCue;
      if (prompt && cue && !cue.ready.includes('hall')) engine.reportVideoCue(cue.id, 'hall', true);
      const due = jobs.filter((j) => j.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!due) break;
      jobs = jobs.filter((j) => j !== due);
      clock = Math.max(clock, due.at);
      due.run();
    }
    clock = end;
  };
  return { engine, elapse };
}

/** What the hall sees and hears, in words. */
function hall({ layers, blackout, wallpaper }: EngineState): Record<string, unknown> {
  const { background: b, slide, audio, messages, pip } = layers;
  return {
    background: b?.kind === 'media' ? b.mediaId : b?.kind === 'input' ? b.inputId : null,
    slide: slide?.slide.id ?? null,
    audio: audio?.mediaId ?? null,
    messages: messages.length,
    box: pip?.source.kind ?? null,
    blackout,
    wallpaper,
  };
}
/** A video starting, crossfading or cued: what only a clear of the background, or of everything, takes away. */
const videos = ({ videoCue, videoStart, videoCrossfade }: EngineState) => ({
  videoCue: videoCue ?? null,
  videoStart: videoStart ?? null,
  videoCrossfade: videoCrossfade ?? null,
});

it('whatever is pressed, in any order: nothing breaks, and each press does what it says and no more', () => {
  const broken: string[] = [];
  for (let seed = 1; seed <= SHOWS; seed++) {
    const random = numbers(seed);
    const { engine, elapse } = show(seed % 2 === 0 ? 3000 : 0);
    const trail: string[] = [];
    const holds = (what: string, is: unknown, meant: unknown) => {
      if (JSON.stringify(is) !== JSON.stringify(meant))
        broken.push(`${what} (show ${String(seed)}): ${trail.slice(-10).join(', ')}`);
    };
    for (let i = 0; i < PRESSES_EACH; i++) {
      const name = NAMES[Math.floor(random() * NAMES.length)] ?? 'next';
      const press = PRESSES[name] ?? { type: 'next' };
      const before = engine.current;
      const result = engine.dispatch(typeof press === 'function' ? press(before) : press);
      trail.push(result.ok ? name : `${name} (refused)`);
      const after = engine.current;
      const starting = [before, after].some((s) => s.videoStart ?? s.videoCrossfade);
      const covered = before.blackout || before.wallpaper;
      if (!result.ok) holds('a refused press changes nothing', after, before);
      if (name === 'next' && before.next) holds('Next always goes on', result.ok, true);
      if (name === 'clear slide' || name === 'clear audio' || name === 'clear messages')
        holds(`${name} leaves the videos`, videos(after), videos(before));
      if (name.startsWith('row') && name !== 'row sound')
        holds(`${name} is seen`, [result.ok, after.blackout, after.wallpaper], [true, false, false]);
      // A sound's row pressed while it plays changes nothing (it plays on): there Oops takes back the change before.
      if (name.startsWith('row') && covered && after !== before && !starting && random() < 0.5) {
        engine.dispatch({ type: 'oops' });
        trail.push('oops');
        holds('Oops of a row pressed under a cover', hall(engine.current), hall(before));
      }
      const was = before.layers.background;
      if (
        name === 'camera' &&
        result.ok &&
        was?.kind === 'media' &&
        after.layers.background?.kind === 'input'
      ) {
        const away = random() < 0.5 ? 60_000 : 2000;
        elapse(away);
        if (engine.current.layers.background === after.layers.background) {
          engine.dispatch({ type: 'toggleInput', inputId: 'cam' });
          elapse(1);
          trail.push(`${String(away / 1000)} s`, 'camera off');
          holds('the camera off again', hall(engine.current)['background'], was.mediaId);
        }
      }
      // Quickly again, or after some seconds, with the next video's first picture there, or late.
      elapse(random() < 0.5 ? 50 : Math.floor(random() * 20_000), random() < 0.9);
    }
  }
  expect(broken).toEqual([]);
}, 30_000);
