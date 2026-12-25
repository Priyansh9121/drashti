import { expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { letTimePass } from '../helpers/helpers';

/*
 * A movement as a sheet of pictures, to judge by eye (alpha.31). Every clock of the page's animations is slowed, those of
 * its style sheets and their waits too, and a place is photographed as it goes; each picture says its own moment.
 */
const SLOWED = 8;

export interface Place31 {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function slowFilm31(
  win: Page,
  file: { out: string; name: string },
  clip: Place31,
  moments: readonly number[],
  act: () => Promise<void>,
  slowed = SLOWED,
): Promise<void> {
  const clock = await win.context().newCDPSession(win);
  await clock.send('Animation.enable');
  await clock.send('Animation.setPlaybackRate', { playbackRate: 1 / slowed });
  await act();
  const from = Date.now();
  const shots: { words: string; bytes: string }[] = [];
  for (const moment of moments) {
    await letTimePass(win, Math.max(0, moment * slowed - (Date.now() - from)), 'the picture’s own moment');
    const at = Math.round((Date.now() - from) / slowed);
    const bytes = await win.screenshot({ clip, scale: 'device' });
    shots.push({ words: `${String(at)} ms`, bytes: bytes.toString('base64') });
  }
  await clock.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await clock.detach();
  await settled31(win);
  await sheet31(win, file, shots);
}

export const settled31 = (win: Page) =>
  expect
    .poll(() =>
      win.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState === 'running')
            .length,
      ),
    )
    .toBe(0);

export async function sheet31(
  win: Page,
  { out, name }: { out: string; name: string },
  shots: readonly { words: string; bytes: string }[],
): Promise<void> {
  const sheet = await win.evaluate(async (shots) => {
    const pictures = await Promise.all(
      shots.map(({ bytes }) =>
        createImageBitmap(new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))])),
      ),
    );
    const [first] = pictures;
    if (!first) return '';
    const across = Math.min(pictures.length, first.width > 1000 ? 2 : 3);
    const [gap, top] = [16, 34];
    const canvas = new OffscreenCanvas(
      across * (first.width + gap) + gap,
      Math.ceil(pictures.length / across) * (first.height + top + gap) + gap,
    );
    const pen = canvas.getContext('2d');
    if (!pen) return '';
    pen.fillStyle = '#3b3b40';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.font = '24px sans-serif';
    pictures.forEach((picture, i) => {
      const x = gap + (i % across) * (first.width + gap);
      const y = gap + Math.floor(i / across) * (first.height + top + gap);
      pen.fillStyle = '#ffffff';
      pen.fillText(shots[i]?.words ?? '', x, y + 24);
      pen.drawImage(picture, x, y + top);
    });
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  }, shots);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${name}.png`), Buffer.from(sheet, 'base64'));
}
