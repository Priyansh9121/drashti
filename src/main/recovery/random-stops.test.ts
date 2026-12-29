import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import type { EngineState } from '../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../shared/lower-thirds/lower-thirds';
import { playbackPosition } from '../../shared/video-and-sound/media';
import { MemoryPlaylistSource } from '../engine/show/playlist-source';
import { ShowEngine } from '../engine/show/show-engine';
import { MemorySlideSource } from '../engine/show/slide-source';
import { RecordingTransport, textSlide } from '../engine/show/testing';
import { savedFrom, startupRecovery } from './live-state';

/*
 * A sabha of random presses, killed at any moment (alpha.33). The show put back is set beside the same show that was
 * never stopped: the same in the hall at once, half a minute later, and after the next press. The same presses at every
 * run; the trail says how it came to it.
 */

const SHOWS = 1500;
const PRESSES_EACH = 25;
const LENGTHS: Record<string, number> = {
  a: 30_000,
  b: 45_000,
  c: 20_000,
  box: 15_000,
  tune: 25_000,
  t1: 12_000,
  t2: 9000,
};

const row = (id: string) => ({ type: 'playItem', playlistId: 'pl', itemId: id }) as const;
const bg = { layer: 'background' } as const;
const PRESSES: Record<string, EngineCommand> = {
  next: { type: 'next' },
  back: { type: 'back' },
  'next item': { type: 'nextItem' },
  'row a': row('a'),
  'row b': row('b'),
  'row words': row('words'),
  'row picture': row('pic'),
  'row c': row('c'),
  'row more words': row('more'),
  'row sound': row('tune'),
  camera: { type: 'toggleInput', inputId: 'cam' },
  'black-out': { type: 'toggleBlackout' },
  wallpaper: { type: 'toggleWallpaper' },
  oops: { type: 'oops' },
  'clear all': { type: 'clearAll' },
  'put it back': { type: 'putBack' },
  'clear background': { type: 'clearLayer', layer: 'background' },
  'clear slide': { type: 'clearLayer', layer: 'slide' },
  'clear audio': { type: 'clearLayer', layer: 'audio' },
  message: { type: 'showMessage', message: { id: 'm', text: 'Placeholder words', seconds: 20 } },
  'box of a video': { type: 'showPip', source: { kind: 'media', mediaId: 'box' } },
  'box of the camera': { type: 'showPip', source: { kind: 'input', inputId: 'cam' } },
  swap: { type: 'swapPip' },
  'box off': { type: 'hidePip' },
  pause: { type: 'pausePlaying', playing: bg },
  play: { type: 'resumePlaying', playing: bg },
  forward: { type: 'skip', layer: 'background', jump: 'forward' },
  'move to 10 s': { type: 'moveTo', playing: bg, toMs: 10_000 },
  'A to B': { type: 'repeatAb', playing: bg, fromMs: 2000, toMs: 6000 },
  'stop A to B': { type: 'stopAb', playing: bg },
  'A to B of the sound': { type: 'repeatAb', playing: { layer: 'audio' }, fromMs: 1000, toMs: 5000 },
  'pause the sound': { type: 'pausePlaying', playing: { layer: 'audio' } },
  'play the sound': { type: 'resumePlaying', playing: { layer: 'audio' } },
  'previous slide': { type: 'previous' },
  'hide message': { type: 'hideMessage', messageId: 'm' },
  'music round': { type: 'setMusicLoop', loop: false },
  music: {
    type: 'playMusic',
    index: 0,
    music: {
      playlistId: 'mu',
      name: 'Placeholder music',
      tracks: [
        { mediaId: 't1', title: 'One' },
        { mediaId: 't2', title: 'Two' },
      ],
      loop: true,
      shuffle: false,
    },
  },
  'pause music': { type: 'pauseMusic' },
  'music on': { type: 'resumeMusic' },
  'next track': { type: 'musicNext' },
  'start timer': { type: 'startTimer', timerId: 'min' },
  'pause timer': { type: 'pauseTimer', timerId: 'min' },
  'reset timer': { type: 'resetTimer', timerId: 'min' },
  'timer alone': { type: 'showTimer', timerId: 'min' },
  'timer for all': { type: 'showAudienceTimer', timerId: 'min' },
  'timer off': { type: 'hideAudienceTimer' },
  stage: { type: 'setStageMessage', text: 'Placeholder for the stage' },
  'stage off': { type: 'clearStageMessage' },
  'lower third': {
    type: 'showLowerThird',
    lowerThird: {
      id: 'lt',
      lines: ['Placeholder name', 'Placeholder title'],
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'hall',
      animation: 'fade-steady',
    },
  },
  'lower third off': { type: 'hideLowerThird' },
  cue: { type: 'cueVideo', mediaId: 'b', playlist: { playlistId: 'pl', itemId: 'b' } },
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

function show(crossfadeMs: number, from = 1_000_000) {
  let clock = from;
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
      mediaKind: (id) => (id === 'pic' ? 'image' : ['tune', 't1', 't2'].includes(id) ? 'audio' : 'video'),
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
  engine.setTimers([
    { id: 'min', name: 'Placeholder timer', kind: 'countdown', durationMs: 60_000, at: null } as never,
  ]);
  const elapse = (ms: number) => {
    const end = clock + ms;
    for (;;) {
      const cue = engine.current.videoCue;
      if (cue && !cue.ready.includes('hall')) engine.reportVideoCue(cue.id, 'hall', true);
      const due = jobs.filter((j) => j.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!due) break;
      jobs = jobs.filter((j) => j !== due);
      clock = Math.max(clock, due.at);
      due.run();
    }
    clock = end;
  };
  return { engine, elapse, now: () => clock };
}

interface Played {
  mediaId?: string | null;
  startedAt: number;
  durationMs?: number;
  loop?: boolean;
}
/** What the hall sees and hears at `now`, in words. */
function hall(s: EngineState, now: number): Record<string, unknown> {
  const { background: b, slide, audio, messages, pip, lowerThird, timer } = s.layers;
  const at = (x: Played | null | undefined) =>
    x ? Math.round(playbackPosition(x as never, (x.durationMs ?? 0) / 1000, now)) : null;
  return {
    background:
      b?.kind === 'media'
        ? [b.mediaId, b.media === 'video' ? at(b) : null, b.media === 'video' ? b.loop : null]
        : b?.kind === 'input'
          ? b.inputId
          : null,
    slide: slide?.timer ? `timer ${slide.timer.timerId}` : (slide?.slide.id ?? null),
    place: [s.live.presentationId, s.live.slideIndex, s.live.playlist?.itemId ?? null],
    audio: audio ? [audio.mediaId, audio.pausedAtMs ?? at(audio), audio.music?.index ?? null] : null,
    messages: messages.map((m) => [m.id, (m as { until?: number }).until]),
    box: pip ? [pip.source, pip.swapped] : null,
    lowerThird: lowerThird?.id ?? null,
    timer: timer?.timerId ?? null,
    timers: s.timers.map((t) => [t.startedAt, t.elapsedMs]),
    stage: s.stageMessage,
    blackout: s.blackout,
    wallpaper: s.wallpaper,
  };
}

it('killed at any moment, the show put back is the one that was never stopped', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-random-stops-'));
  const files = { state: join(dir, 'live-state.json'), cleanMark: join(dir, 'live-state.clean') };
  const broken = new Map<string, string[]>();
  let count = 0;
  try {
    for (let seed = 1; seed <= SHOWS; seed++) {
      const random = numbers(seed);
      const crossfade = seed % 2 === 0 ? 3000 : 0;
      const a = show(crossfade);
      const trail: string[] = [];
      for (let i = 0; i < 1 + Math.floor(random() * PRESSES_EACH); i++) {
        const name = NAMES[Math.floor(random() * NAMES.length)] ?? 'next';
        const press = PRESSES[name] ?? { type: 'next' };
        const result = a.engine.dispatch(press);
        const wait = random() < 0.5 ? 50 : Math.floor(random() * 20_000);
        a.elapse(wait);
        trail.push(`${name}${result.ok ? '' : ` (refused: ${result.message})`} ${String(wait)}`);
      }
      const { current } = a.engine;
      // Kept out: a video that starts, crossfades or is cued comes back cued, by the owner's word.
      if (current.videoStart ?? current.videoCrossfade ?? current.videoCue) continue;
      count++;
      writeFileSync(
        files.state,
        JSON.stringify(savedFrom(current, 'run', new Date(a.now()), 0, a.engine.slideAt())),
      );
      // Saved a while before the stop, as it is once a minute.
      const since = Math.floor(random() * 3) * 7000;
      const { current: then } = a.engine;
      a.elapse(since);
      if (a.engine.current !== then) continue;
      // Put back, a file going round from A to B plays on as after Stop.
      for (const layer of ['background', 'audio'] as const)
        a.engine.dispatch({ type: 'stopAb', playing: { layer } });
      const b = show(crossfade, a.now());
      const { putBack } = startupRecovery(files, { now: new Date(b.now()) });
      if (putBack) b.engine.restore(putBack);
      const same = (when: string) => {
        const [is, meant] = [hall(b.engine.current, b.now()), hall(a.engine.current, a.now())];
        for (const key of Object.keys(meant))
          if (JSON.stringify(is[key]) !== JSON.stringify(meant[key])) {
            const what = `${when}: ${key}`;
            broken.set(what, [
              ...(broken.get(what) ?? []),
              `#${String(seed)} ${JSON.stringify(is[key])} not ${JSON.stringify(meant[key])} after ${trail.slice(-6).join(', ')}`,
            ]);
            return false;
          }
        return true;
      };
      if (!same('at once')) continue;
      a.elapse(500);
      b.elapse(500);
      if (!same('0.5 s later')) continue;
      a.elapse(30_000);
      b.elapse(30_000);
      if (!same('30 s later')) continue;
      for (const press of [{ type: 'next' }, { type: 'nextItem' }] as const) {
        a.engine.dispatch(press);
        b.engine.dispatch(press);
        a.elapse(50);
        b.elapse(50);
        if (!same(`after ${press.type}`)) break;
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // Most of them were stopped with something up, and none of what is kept out above.
  expect(count).toBeGreaterThan(SHOWS / 2);
  expect(
    [...broken].map(([what, trails]) => `${what} (${String(trails.length)} shows): ${trails[0] ?? ''}`),
  ).toEqual([]);
}, 60_000);
