import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';

/*
 * The longest sabha (alpha.31, hard testing): what happens in an evening of four hours, and the media for it. Twenty
 * rounds of twelve minutes: a song, a video, two songs, a video. In all 800 slides, 60 songs with their sound, 40
 * videos, a lower third every minute, 40 animated timers that run to zero, a message every five minutes. The same list
 * is played at its own pace (four hours) or pressed (`pace` 8: half an hour). Placeholder words, generated media only.
 */

export const MINUTE = 60_000;
export const ROUND = 12 * MINUTE;
export const ROUNDS = 20;
export const SONGS = 60;
export const VIDEOS = 40;
/** Slides in each song, but for one more in the third song of a round: 60 x 13 + 20 = 800. */
export const SONG_SLIDES = 13;
const SONG_MS = 2 * MINUTE;
const VIDEO_MS = 3 * MINUTE;

export type Happening =
  /** A song's row in the playlist: its first slide, its sound, a picture behind it. */
  | { at: number; what: 'song'; n: number }
  | { at: number; what: 'next'; n: number }
  /** A video's row; the last song's sound stops. */
  | { at: number; what: 'video'; n: number }
  /** An animated timer over the video, that runs to zero there. */
  | { at: number; what: 'timer'; n: number }
  | { at: number; what: 'lowerThird'; n: number }
  | { at: number; what: 'lowerThirdOff'; n: number }
  | { at: number; what: 'message'; n: number }
  | { at: number; what: 'messageOff'; n: number }
  | { at: number; what: 'stageMessage'; n: number }
  | { at: number; what: 'stageMessageOff'; n: number }
  /** Nothing goes on for a moment, as between two parts of a sabha: the evening's clock stands meanwhile. */
  | { at: number; what: 'rest'; n: number };

/** How many slides song `n` has. */
export const slidesOf = (n: number): number => SONG_SLIDES + (n % 3 === 2 ? 1 : 0);

/** The rounds after which the hall rests: the first, then every third. */
export const restAfter = (round: number): boolean => round % 3 === 0;

/** Everything that happens in the first `minutes` of the evening, in its order. */
export function evening(minutes = (ROUNDS * ROUND) / MINUTE): Happening[] {
  const out: Happening[] = [];
  let slide = 0;
  const song = (from: number, n: number) => {
    out.push({ at: from, what: 'song', n });
    slide++;
    const many = slidesOf(n);
    for (let s = 1; s < many; s++) out.push({ at: from + (s * SONG_MS) / many, what: 'next', n: slide++ });
  };
  const video = (from: number, n: number) => {
    out.push({ at: from, what: 'video', n }, { at: from + 15_000, what: 'timer', n });
  };
  for (let r = 0; r < ROUNDS; r++) {
    const from = r * ROUND;
    song(from, 3 * r);
    video(from + SONG_MS, 2 * r);
    song(from + SONG_MS + VIDEO_MS, 3 * r + 1);
    song(from + 2 * SONG_MS + VIDEO_MS, 3 * r + 2);
    video(from + 3 * SONG_MS + VIDEO_MS, 2 * r + 1);
    if (restAfter(r)) out.push({ at: from + ROUND, what: 'rest', n: r / 3 });
  }
  for (let m = 0; m < (ROUNDS * ROUND) / MINUTE; m++) {
    const from = m * MINUTE;
    out.push(
      { at: from + 10_000, what: 'lowerThird', n: m },
      { at: from + 40_000, what: 'lowerThirdOff', n: m },
    );
    if (m % 5 === 1)
      out.push({ at: from + 20_000, what: 'message', n: m }, { at: from + 55_000, what: 'messageOff', n: m });
    if (m % 5 === 3)
      out.push(
        { at: from + 25_000, what: 'stageMessage', n: m },
        { at: from + 58_000, what: 'stageMessageOff', n: m },
      );
  }
  return out.filter((h) => h.at <= minutes * MINUTE).sort((a, b) => a.at - b.at);
}

/** What the evening's media is, in a folder that is kept from run to run (making it takes some minutes). */
export interface EveningMedia {
  songs: string[];
  videos: string[];
  pictures: string[];
  /** White for a tenth of a second each second, a beep with it: sound against picture, read from a recording. */
  flash: string;
}

/**
 * 60 songs' sounds (two minutes and a half each), 40 videos in full HD with sound (three minutes and a quarter), eight
 * pictures. Each video is a file of its own to the library, though only four pictures move in them. `share` of the
 * videos and songs is made for a rehearsal, never fewer than one round's.
 */
export function eveningMedia(ffmpeg: string, dir: string, rounds = ROUNDS): EveningMedia {
  mkdirSync(dir, { recursive: true });
  const make = (name: string, args: string[]): string => {
    const out = join(dir, name);
    if (existsSync(out)) return out;
    // Whole or not there: a run stopped half-way leaves no broken file behind for the next.
    const part = join(dir, `part ${name}`);
    const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args, part], {
      stdio: 'pipe',
    });
    if (r.status !== 0)
      throw new Error(`FFmpeg could not make ${name}: ${r.stderr.toString().slice(0, 300)}`);
    renameSync(part, out);
    return out;
  };
  const bases = [0, 1, 2, 3].map((i) =>
    make(`base ${String(i)}.mp4`, [
      ...[
        '-f',
        'lavfi',
        '-i',
        `testsrc2=size=1920x1080:rate=${i === 3 ? '25' : '30'},hue=h=${String(i * 80)}`,
      ],
      ...['-f', 'lavfi', '-i', `sine=frequency=${String(262 + 66 * i)}:sample_rate=48000`],
      ...['-t', '195', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-maxrate', '2500k'],
      ...['-bufsize', '5000k', '-g', '60', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-shortest'],
    ]),
  );
  return {
    videos: Array.from({ length: Math.min(VIDEOS, 2 * rounds) }, (_, n) =>
      make(`Placeholder video ${String(n + 1).padStart(2, '0')}.mp4`, [
        ...[
          '-i',
          bases[n % bases.length] ?? '',
          '-c',
          'copy',
          '-metadata',
          `title=Placeholder ${String(n + 1)}`,
        ],
      ]),
    ),
    songs: Array.from({ length: Math.min(SONGS, 3 * rounds) }, (_, n) =>
      make(`Placeholder song ${String(n + 1).padStart(2, '0')}.m4a`, [
        ...['-f', 'lavfi', '-i', `sine=frequency=${String(196 + 7 * n)}:sample_rate=44100`],
        ...['-t', '150', '-c:a', 'aac', '-b:a', '128k'],
      ]),
    ),
    pictures: Array.from({ length: 8 }, (_, n) =>
      make(`Placeholder picture ${String(n + 1)}.png`, [
        ...['-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=1,hue=h=${String(45 * n)}:s=0.6,boxblur=40`],
        ...['-frames:v', '1'],
      ]),
    ),
    flash: make('Placeholder flash and beep.mp4', [
      ...['-f', 'lavfi', '-i'],
      `color=c=black:s=320x180:r=30:d=120,drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='between(mod(t,1),0.5,0.599)'`,
      ...['-f', 'lavfi', '-i'],
      `aevalsrc=exprs='if(between(mod(t,1),0.5,0.599),0.5*sin(2*PI*1000*t),0)':s=48000:d=120`,
      ...[
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-g',
        '30',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
      ],
    ]),
  };
}

/** The words of song `n`, a stanza to a slide. */
export const songWords = (n: number): string =>
  Array.from(
    { length: slidesOf(n) },
    (_, s) =>
      `Placeholder line ${String(s + 1)} of song ${String(n + 1)}\nનમૂના પંક્તિ ${String(s + 1)}\nPlaceholder second line`,
  ).join('\n\n');
