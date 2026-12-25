import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readInfo } from '../../../convert/plan/read-info';
import { ffmpegHere, testFfmpeg } from '../../../testing/processes/ffmpeg-here';
import type { ParsedPresentation } from '../../work/model';
import { makeTestKey } from '../../testing/make-key';
import { runFfmpeg } from '../cut';
import { addDeckMedia } from '../deck-import';
import { readKeyDeck } from './key-deck';
import { joinArgs, withJoinedSoundtrack } from './key-soundtrack';

/*
 * alpha.28 (#8; the owner: "the Keynote soundtrack must not be lost"): a soundtrack of several songs plays as one sound
 * across the deck, the songs joined in Keynote's order by Drashti's own FFmpeg; a Keynote movie's end point is its
 * clip's end.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const folder = () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-key-soundtrack-'));
  roots.push(root);
  return root;
};

const ffmpeg = testFfmpeg();
const withFfmpeg = ffmpegHere(ffmpeg) ? it : it.skip;

describe('a Keynote soundtrack of several songs', () => {
  it('is joined in Keynote’s order, each song as 48 kHz stereo, by readers of sounds only', () => {
    const args = joinArgs(['/a/one.m4a', '/a/two.mp3'], '/a/out.m4a');
    expect(args.filter((a) => a === '-i')).toHaveLength(2);
    expect(args.indexOf('/a/one.m4a')).toBeLessThan(args.indexOf('/a/two.mp3'));
    expect(args).toContain('-format_whitelist');
    expect(args[args.indexOf('-filter_complex') + 1]).toBe(
      '[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a0];' +
        '[1:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a1];' +
        '[a0][a1]concat=n=2:v=0:a=1[out]',
    );
    expect(args.at(-1)).toBe('/a/out.m4a');
  });

  withFfmpeg('plays as one sound as long as its songs together, named for the deck', async () => {
    const root = folder();
    const tone = async (name: string, seconds: number, rate: number) => {
      const out = join(root, name);
      const r = await runFfmpeg(ffmpeg, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=440:sample_rate=${String(rate)}:duration=${String(seconds)}`,
        '-c:a',
        'aac',
        out,
      ]);
      expect(r.code).toBe(0);
      return readFileSync(out);
    };
    const file = join(root, 'Placeholder Keynote.key');
    writeFileSync(
      file,
      makeTestKey({
        soundtrack: { files: ['Placeholder one-9010.m4a', 'Placeholder two-9011.m4a'], mode: 1 },
        slides: [{}, {}],
        data: {
          'Placeholder one-9010.m4a': await tone('one.m4a', 1, 44_100),
          'Placeholder two-9011.m4a': await tone('two.m4a', 2, 48_000),
        },
      }),
    );
    const deck = await readKeyDeck(file);
    const got = await withJoinedSoundtrack(
      deck,
      file,
      'Placeholder Keynote.key',
      join(root, 'joined'),
      ffmpeg,
    );
    expect(got.joined).toBe(true);
    const track = got.deck.slides[0]?.deck?.media[0];
    expect(track).toMatchObject({
      shapeId: 'soundtrack',
      name: 'Placeholder Keynote soundtrack',
      file: join(root, 'joined', 'Placeholder Keynote soundtrack.m4a'),
      loop: true,
      acrossSlides: 999,
    });
    const info = await readInfo(ffmpeg, track?.file ?? '');
    expect(info.durationMs).toBeGreaterThan(2900);
    expect(info.durationMs).toBeLessThan(3200);
  });

  it('plays its first song alone when there is no FFmpeg to join them', async () => {
    const root = folder();
    const file = join(root, 'Placeholder Keynote.key');
    writeFileSync(
      file,
      makeTestKey({
        soundtrack: { files: ['Placeholder one-9010.m4a', 'Placeholder two-9011.m4a'], mode: 0 },
        slides: [{}],
        data: { 'Placeholder one-9010.m4a': Buffer.from('a'), 'Placeholder two-9011.m4a': Buffer.from('b') },
      }),
    );
    const deck = await readKeyDeck(file);
    const got = await withJoinedSoundtrack(deck, file, 'Placeholder Keynote.key', join(root, 'joined'), null);
    expect(got.joined).toBe(false);
    expect(got.deck.slides[0]?.deck?.media[0]).toMatchObject({ part: 'Data/Placeholder one-9010.m4a' });
    expect(got.deck.slides[0]?.deck?.media[0]?.file).toBeUndefined();
  });
});

describe('a Keynote movie’s end point', () => {
  it('is its clip’s end, its start point its start', async () => {
    const root = folder();
    const file = join(root, 'Placeholder Keynote.key');
    writeFileSync(
      file,
      makeTestKey({
        slides: [
          {
            movies: [{ file: 'Placeholder clip-9001.mov', x: 0, y: 0, w: 1920, h: 1080, start: 1.5, end: 9 }],
          },
        ],
        data: { 'Placeholder clip-9001.mov': Buffer.from('placeholder') },
      }),
    );
    const parsed: ParsedPresentation = {
      name: 'Placeholder',
      ref: null,
      width: 1920,
      height: 1080,
      notes: '',
      groups: [
        {
          name: '',
          color: null,
          slides: [{ label: '', notes: '', background: null, enabled: true, elements: [], cues: [] }],
        },
      ],
      arrangements: [],
      selectedArrangement: null,
      media: [],
      issues: [],
    };
    const added = await addDeckMedia(parsed, await readKeyDeck(file), file, file, root, null, root);
    expect(added.videos).toBe(1);
    expect(parsed.media[0]?.markers).toEqual({ startMs: 1500, endMs: 9000, markers: [] });
  });
});
