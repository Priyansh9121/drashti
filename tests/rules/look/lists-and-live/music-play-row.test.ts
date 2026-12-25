import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

/*
 * Audio's row "Play the music" and the room for Play's and Pause's words (music/play-words.ts; skips.spec.ts:286,
 * the lead's ruling A, 2 Dec 2026). Below the row's width with its words, the button is its icon; at or above it, its
 * words show as before. So each word's room must be the row's own width with that word, from the window's own font,
 * and only a step over it: a room under it leaves loop and shuffle on a line of their own at 1024 wide beside the tool
 * rail, and a room well over it drops the words where they fit. The font is the one the window draws buttons in
 * (render/letters/fonts.css: Noto Sans, fontsource's latin face, weight 500 for a secondary button’s words, text-base 16 px on the largest).
 * Its advances are read from the file itself, kerning aside (it only narrows a word). A renderer test reads no file,
 * so this half is here, as live-rest-sections.test.ts is.
 */

const ROOT = join(__dirname, '..', '..', '..', '..');
const FONT = join(
  ROOT,
  'node_modules',
  '@fontsource',
  'noto-sans',
  'files',
  'noto-sans-latin-500-normal.woff',
);
const WORDS = readFileSync(join(ROOT, 'src', 'renderer', 'src', 'music', 'play-words.ts'), 'utf8');
const PLAYER = readFileSync(join(ROOT, 'src', 'renderer', 'src', 'music', 'MusicPlayer.tsx'), 'utf8');

/** A word's advance at this size in the WOFF 1.0 font (its hmtx through its cmap's format 4 table). */
function advance(file: string, text: string, px: number): number {
  const data = readFileSync(file);
  if (data.toString('latin1', 0, 4) !== 'wOFF') throw new Error('not a WOFF 1.0 font');
  const tables = new Map<string, Buffer>();
  for (let i = 0, at = 44; i < data.readUInt16BE(12); i++, at += 20) {
    const offset = data.readUInt32BE(at + 4);
    const compressed = data.readUInt32BE(at + 8);
    const size = data.readUInt32BE(at + 12);
    const raw = data.subarray(offset, offset + compressed);
    tables.set(data.toString('latin1', at, at + 4), compressed < size ? inflateSync(raw) : raw);
  }
  const table = (tag: string) => {
    const found = tables.get(tag);
    if (!found) throw new Error(`no ${tag} table`);
    return found;
  };
  const unitsPerEm = table('head').readUInt16BE(18);
  const metrics = table('hhea').readUInt16BE(34);
  const hmtx = table('hmtx');
  const cmap = table('cmap');
  const glyphOf = (code: number): number => {
    for (let i = 0; i < cmap.readUInt16BE(2); i++) {
      const sub = cmap.readUInt32BE(8 + i * 8);
      if (cmap.readUInt16BE(sub) !== 4) continue;
      const segments = cmap.readUInt16BE(sub + 6) / 2;
      const ends = sub + 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const ranges = deltas + segments * 2;
      for (let s = 0; s < segments; s++) {
        if (code > cmap.readUInt16BE(ends + s * 2) || code < cmap.readUInt16BE(starts + s * 2)) continue;
        const range = cmap.readUInt16BE(ranges + s * 2);
        const delta = cmap.readInt16BE(deltas + s * 2);
        if (range === 0) return (code + delta) & 0xffff;
        const glyph = cmap.readUInt16BE(
          ranges + s * 2 + range + (code - cmap.readUInt16BE(starts + s * 2)) * 2,
        );
        return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
      }
    }
    throw new Error(`no glyph for ${String.fromCodePoint(code)}`);
  };
  let units = 0;
  for (const ch of text)
    units += hmtx.readUInt16BE(Math.min(glyphOf(ch.codePointAt(0) ?? 0), metrics - 1) * 4);
  return (units * px) / unitsPerEm;
}

/*
 * The row without Play's or Pause's words (MusicPlayer.tsx, ui/buttons/Button.tsx's sizes): previous and next, md icon buttons
 * (32 px); the two skips, compact sm icon buttons (28 px) a gap-1 apart; loop and shuffle, sm icon buttons (28 px) a
 * gap-1 apart; and gap-1 (4 px) between the row's five parts. The button with words, the largest of them since alpha.31
 * (lg): a 1 px border each side, px-4, its 18 px icon and gap-2 (8 px) before the words, at 16 px.
 */
const ROW_BUT_THE_BUTTON = 32 + 32 + (28 + 4 + 28) + (28 + 4 + 28) + 4 * 4;
const BUTTON_BUT_THE_WORDS = 2 + 2 * 16 + 18 + 8;
const WORDS_PX = 16;
const REM = 16;

/** Each word's room as play-words.ts gives it, in px, checked against the classes written out there. */
function roomOf(word: 'Pause' | 'Play'): number {
  const found = new RegExp(`${word}: \\{\\s*room: '([0-9.]+)rem'`, 'u').exec(WORDS);
  if (!found?.[1]) throw new Error(`no room for ${word} in play-words.ts`);
  const rem = found[1];
  for (const cls of [`@max-[${rem}rem]/music-row:sr-only`, `@max-[${rem}rem]/music-row:w-10`])
    expect(WORDS, `${word}'s ${cls} written out whole`).toContain(cls);
  return parseFloat(rem) * REM;
}

describe('Audio’s row “Play the music” and the room for Play’s and Pause’s words', () => {
  it('reads the window’s font: Noto Sans Medium at 16 px', () => {
    expect(advance(FONT, 'Pause', WORDS_PX)).toBeCloseTo(45.91, 1);
    expect(advance(FONT, 'Play', WORDS_PX)).toBeCloseTo(31.68, 1);
  });

  for (const word of ['Pause', 'Play'] as const)
    it(`${word}: its room is the row's own width with its words, and only a step over it (under 4 px)`, () => {
      const row = ROW_BUT_THE_BUTTON + BUTTON_BUT_THE_WORDS + advance(FONT, word, WORDS_PX);
      const room = roomOf(word);
      expect(
        room,
        `${word}'s room ${String(room)} px against its row ${row.toFixed(2)} px`,
      ).toBeGreaterThanOrEqual(row);
      expect(room - row).toBeLessThan(4);
    });

  it('with its icon alone the row is 240 px, so it keeps one line where the words would not fit', () => {
    expect(ROW_BUT_THE_BUTTON + 40).toBe(240);
  });

  it('the row is the container, with the parts the widths above count', () => {
    expect(PLAYER).toContain('className={`${MUSIC_ROW} flex flex-wrap items-center gap-1`}');
    expect(PLAYER).toContain('<SkipButtons layer="audio" shown={playing ? skips : null} compact />');
  });

  for (const word of ['Pause', 'Play'] as const)
    it(`${word} in MusicPlayer.tsx: a show control named ${word}, its square and its words by its room, its tooltip only while they are hidden`, () => {
      const at = PLAYER.indexOf(
        `<Tooltip content="${word}" describes={false} onlyWhen={() => wordsHidden(playWords.current)}>`,
      );
      expect(at, `${word}'s tooltip`).toBeGreaterThan(-1);
      const button = PLAYER.slice(at, PLAYER.indexOf('</Tooltip>', at));
      for (const part of [
        '<Button',
        'size="lg"',
        'variant="secondary"',
        'instant',
        `aria-label="${word}"`,
        `className={PLAY_WORDS.${word}.square}`,
        `data-testid="music-${word.toLowerCase()}"`,
        `<span ref={playWords} className={PLAY_WORDS.${word}.words}>`,
      ])
        expect(button, `${word}: ${part}`).toContain(part);
    });
});
