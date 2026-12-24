/*
 * Lyrics as plain text, the one format for importing .txt files and for
 * editing a presentation's words:
 *
 *   [Verse 1]            a line in square brackets starts a group
 *   first line
 *   second line          lines together make one slide
 *                        a blank line starts the next slide
 *   third line
 *
 *   [Chorus]
 *   ...
 *   [Verse 1]            a header again with no text after it repeats that
 *                        group: the words are sung in that order
 *
 * Text before the first header goes into a group with no name.
 */

import { SLIDES_MOST, TEXT_MOST } from './model';
import { nfc } from './nfc';
import { cutText } from './text';

const HEADER = /^\[([^\]\n]{1,80})\]$/u;

export interface LyricsGroup {
  name: string;
  /** Each slide's lines. */
  slides: string[][];
}

export interface ParsedLyrics {
  /** Groups with words, in the order written (a repeat header adds none). */
  groups: LyricsGroup[];
  /** The groups as sung, as indexes into `groups` (repeats included). */
  order: number[];
  /** A header came again with no words: the order differs from the groups. */
  repeats: boolean;
  /** Headers with no words that repeat nothing: left out. */
  emptyGroups: string[];
  /** Slides beyond the limit, left out. */
  droppedSlides: number;
  /** The slides (1 for the first) whose words go on in the next: too many for one, with "fit". */
  goOn: number[];
}

/** A group's name as a key: case does not matter ("verse 1" is "Verse 1"). */
export const groupKey = (name: string): string => name.trim().toLocaleLowerCase('en');

/** The line that starts a group. A name of several lines is written on one. */
export const headerLine = (name: string): string => `[${name.replace(/\s+/gu, ' ').trim() || ' '}]`;
/** The name of the group a line starts; null for a line of words. */
export const headerOf = (line: string): string | null => HEADER.exec(line)?.[1]?.trim() ?? null;

/** Up to the last sentence's end, where one is in the last tenth of a text box. */
const SENTENCES = /^.{18000,}[.!?।॥][”’"')]* /su;

/** A line longer than one text box holds, in parts it does: each to the end of a sentence, else of a word. */
function partsOf(line: string): string[] {
  if (nfc(line).length <= TEXT_MOST.letters) return [line];
  const parts: string[] = [];
  let rest = nfc(line);
  while (rest.length > TEXT_MOST.letters) {
    const most = cutText(rest, TEXT_MOST.letters);
    // One letter with more marks than that is no letter of any language: it is cut as it comes.
    const part =
      (SENTENCES.exec(most) ?? /^.+ /su.exec(most))?.[0] ?? (most || rest.slice(0, TEXT_MOST.letters));
    parts.push(part.trimEnd());
    rest = rest.slice(part.length).trimStart();
  }
  return rest === '' ? parts : [...parts, rest];
}

/**
 * A slide's lines as the slides that hold them all: one, but for a talk with no empty line in it, which goes on in the
 * next. Counted as they are kept, in NFC: ड़ written as one letter is two there.
 */
function slidesThatFit(lines: readonly string[]): string[][] {
  const slides: string[][] = [];
  let left = 0;
  for (const line of lines.flatMap(partsOf)) {
    const length = Math.max(line.length, nfc(line).length);
    const last = slides.at(-1);
    if (last && length < left && last.length < TEXT_MOST.runs) {
      last.push(line);
      left -= length + 1;
    } else {
      slides.push([line]);
      left = TEXT_MOST.letters - length;
    }
  }
  return slides;
}

/**
 * `fit`: words too many for one slide go on in the next. Without, a slide's words stay together, however many.
 * `header` tells which lines start a group, for words that are a presentation's already.
 */
export function parseLyrics(
  text: string,
  maxSlides = SLIDES_MOST,
  fit = false,
  header: (line: string) => string | null = headerOf,
): ParsedLyrics {
  const lines = text
    .replace(/\r\n?/gu, '\n')
    .split('\n')
    .map((l) => l.replace(/\t/gu, ' ').trim());
  const written: LyricsGroup[] = [];
  let current: LyricsGroup | null = null;
  let pending: string[] = [];
  let slides = 0;
  let droppedSlides = 0;
  const goOn: number[] = [];
  /** Groups whose slides came past the limit: neither without words nor repeats. */
  const past = new Set<LyricsGroup>();
  const flush = () => {
    if (pending.length === 0) return;
    if (!current) {
      current = { name: '', slides: [] };
      written.push(current);
    }
    const made = fit ? slidesThatFit(pending) : [pending];
    if (made.length > 1) goOn.push(slides + 1);
    for (const lines of made)
      if (slides < maxSlides) {
        current.slides.push(lines);
        slides++;
      } else {
        droppedSlides++;
        past.add(current);
      }
    pending = [];
  };
  for (const line of lines) {
    const name = header(line);
    if (name !== null) {
      flush();
      current = { name, slides: [] };
      written.push(current);
    } else if (line === '') {
      flush();
    } else {
      pending.push(line);
    }
  }
  flush();

  // A header with no words repeats the earlier group of that name; the rest are left out.
  const groups: LyricsGroup[] = [];
  const order: number[] = [];
  const byName = new Map<string, number>();
  const emptyGroups: string[] = [];
  let repeats = false;
  for (const g of written) {
    const key = groupKey(g.name);
    if (g.slides.length > 0) {
      groups.push(g);
      order.push(groups.length - 1);
      if (!byName.has(key)) byName.set(key, groups.length - 1);
      continue;
    }
    if (past.has(g)) continue;
    const earlier = byName.get(key);
    if (earlier !== undefined) {
      order.push(earlier);
      repeats = true;
    } else {
      emptyGroups.push(g.name);
    }
  }
  return { groups, order, repeats, emptyGroups, droppedSlides, goOn };
}

/** Groups and their slides as plain text, in the format parseLyrics reads. */
export function lyricsText(groups: readonly LyricsGroup[]): string {
  const blocks: string[] = [];
  groups.forEach((g, i) => {
    const slides = g.slides.map((lines) => lines.join('\n')).join('\n\n');
    // Only a nameless group at the very start can go without a header.
    const header = g.name === '' && i === 0 ? '' : `${headerLine(g.name)}\n`;
    blocks.push(`${header}${slides}`);
  });
  return `${blocks.join('\n\n')}\n`;
}
