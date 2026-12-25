import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { shownMirrored } from './mp4-mirror';
import { HEARD_HZ, samePicture, sameSound, SEEN_SIDE } from './same-as-source';

/** Two seconds of the new video's sound beside its source's, `apartMs` of it later (`laterMs` past 0.7 s), `loud` as it is. */
function pcm(apartMs: number, loud = 8000, hz = 150, laterMs = apartMs): Buffer {
  // Something like a voice: tones that change, never the same twice.
  const voice = (t: number) =>
    Math.sin(2 * Math.PI * hz * t + 30 * Math.sin(5 * t)) * (0.6 + 0.4 * Math.sin(11 * t * t));
  const out = Buffer.alloc(HEARD_HZ * 2 * 4);
  for (let n = 0; n < HEARD_HZ * 2; n++) {
    out.writeInt16LE(Math.round(loud * voice(n / HEARD_HZ)), n * 4);
    out.writeInt16LE(
      Math.round(loud * voice(n / HEARD_HZ + (n < 0.7 * HEARD_HZ ? apartMs : laterMs) / 1000)),
      n * 4 + 2,
    );
  }
  return out;
}
it('a sound is its source’s own when it is at most 40 ms from it; silence on both sides is the same', () => {
  for (const apart of [0, 5, -35, 38]) expect(sameSound(pcm(apart))).toBe(true);
  for (const apart of [60, -90, 440, 2600]) expect(sameSound(pcm(apart))).toBe(false);
  expect(sameSound(pcm(2600, 20))).toBe(true);
  // Half a sample apart, at any pitch: a bell of 1 kHz and more too.
  for (const hz of [200, 1000, 1500, 1800])
    for (const apart of [0, 0.03, 0.125, 0.25, 10.1])
      expect(sameSound(pcm(apart, 8000, hz)), `${String(hz)} Hz, ${String(apart)} ms`).toBe(true);
  for (const hz of [200, 1000, 1500]) expect(sameSound(pcm(300, 8000, hz))).toBe(false);
  // A gap in the source, filled a little earlier on one side than on the other: each within 40 ms of its place.
  expect(sameSound(pcm(-15, 8000, 150, 21))).toBe(true);
  expect(sameSound(pcm(-15, 8000, 150, 90))).toBe(false);
  // One side silent, and nothing at all.
  const half = pcm(0);
  for (let n = 0; n < half.length; n += 4) half.writeInt16LE(0, n);
  expect(sameSound(half)).toBe(false);
  expect(sameSound(Buffer.alloc(0))).toBe(false);
});

it('a picture is its source’s own when one about that moment is the very same: not a mirrored or turned one', () => {
  const picture = (at: (x: number, y: number) => number) =>
    Buffer.from(
      Array.from({ length: SEEN_SIDE ** 2 }, (_, n) => at(n % SEEN_SIDE, Math.floor(n / SEEN_SIDE))),
    );
  const made = picture((x, y) => x * 5 + y);
  const later = picture((x, y) => x * 4 + y);
  expect(samePicture(Buffer.concat([made, later, made]))).toBe(true);
  for (const other of [picture((x, y) => (31 - x) * 5 + y), picture((x, y) => y * 5 + x), Buffer.alloc(0)])
    expect(samePicture(Buffer.concat([made, later, other]))).toBe(false);
});

it('a file whose matrices cannot be told counts as mirrored, at once however many boxes it has', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-mirror-'));
  try {
    const file = join(dir, 'boxes.mp4');
    const free = Buffer.alloc(8 * 500_000);
    for (let at = 0; at < free.length; at += 8) free.writeUInt32BE(8, at);
    const open = openSync(file, 'w');
    writeSync(open, free);
    closeSync(open);
    const from = performance.now();
    expect(shownMirrored(file)).toBe(true);
    expect(performance.now() - from).toBeLessThan(200);
    // And many inside many: 900 tracks of 900 boxes each (x5).
    const box = (type: string, inside: Buffer) => {
      const head = Buffer.alloc(8);
      head.writeUInt32BE(8 + inside.length);
      head.write(type, 4, 'latin1');
      return Buffer.concat([head, inside]);
    };
    const track = box('trak', free.subarray(0, 8 * 900));
    writeFileSync(file, box('moov', Buffer.concat(Array<Buffer>(900).fill(track))));
    const again = performance.now();
    expect(shownMirrored(file)).toBe(true);
    expect(performance.now() - again).toBeLessThan(200);
    writeFileSync(file, 'Placeholder, not a video');
    expect(shownMirrored(file)).toBe(true);
    expect(shownMirrored(join(dir, 'gone.mp4'))).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
