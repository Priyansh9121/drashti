/*
 * The lines of a PDF's page, each a box of words that can be changed, or left as it is printed. A PDF paints letters at
 * places, some programs one by one, and does not always say truly which letters they are: an old Gujarati or Hindi font
 * puts them on Latin letters, and joined letters often have no letter at all. Words that may be wrong are never offered:
 * wrong words in the box are worse than none.
 */

import { krishnaReader } from './pdf-krishna';

/** One letter as PDF.js gives it to a paint order; a number between letters is a move. */
interface Glyph {
  unicode: string;
  width: number;
  /** Its place in its font: a letter the PDF says nothing about is given this for its letter. */
  originalCharCode?: number;
  /** What it is called in the font itself. */
  fontChar?: string;
  isSpace?: boolean;
}
export interface PdfFont {
  name?: string;
  data?: Uint8Array;
  fontMatrix?: readonly number[];
  vertical?: boolean;
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
  /** The kind of letters it has. */
  fallbackName?: string;
}
type Matrix = readonly [number, number, number, number, number, number];
/** A page's paint orders as PDF.js lists them, the fonts they name, and how the page lies as it is seen. */
export interface PdfOrders {
  fnArray: readonly number[];
  argsArray: readonly unknown[];
  ops: Readonly<Record<string, number>>;
  font: (name: string) => PdfFont | undefined;
  page: readonly number[];
  /** What each marked part says it is, in the order the parts begin. */
  said: readonly (string | undefined)[];
}
/** A letter, or what a marked part says for its letters, at its place on the page as it is seen. */
interface Letter {
  text: string;
  start: number;
  end: number;
  baseline: number;
  size: number;
  font: string;
  show: number;
  /** It stands upright, and it is a letter that can be known. */
  sure: boolean;
  /** No letter is known for it: it is only its place in the font. */
  bare: boolean;
  /** Its place in the font, where the PDF's own word for it is taken. */
  code: number | undefined;
  /** Said by the PDF itself. */
  said: boolean;
  /** How much else was painted before it: a line does not go on past that. */
  under: number;
}
/** A line on the page; `letters` tells which paint order and which font each piece of its words is from. */
export interface PdfLine {
  letters: { text: string; show: number; font: string }[];
  /** All the paint orders with a letter in it. */
  shows: number[];
  text: string;
  start: number;
  end: number;
  baseline: number;
  size: number;
  /** Whether its words are truly the ones that are printed. */
  sure: boolean;
}

const PAINTS = [
  'shadingFill',
  'paintImageXObject',
  'paintImageXObjectRepeat',
  'paintInlineImageXObject',
  'paintInlineImageXObjectGroup',
  'paintImageMaskXObject',
  'paintImageMaskXObjectGroup',
  'paintImageMaskXObjectRepeat',
  'paintSolidColorImageMask',
];
const SAME: Matrix = [1, 0, 0, 1, 0, 0];
const over = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const LATIN = /^[!-~]$/u;
/** What KrishnaUni itself calls a letter; a sign beside these is one of the old Krishna font. */
const UNICODE = /^[ -~\u0964\u0965\u0A80-\u0AFF\u2010-\u2026]+$/u;
/** Six numbers in one list of any kind, or as six words of an order. */
function matrixOf(value: unknown): Matrix {
  const m = value && typeof value === 'object' ? Array.from(value as ArrayLike<unknown>, Number) : [];
  return m.length === 6 && m.every(Number.isFinite) ? (m as unknown as Matrix) : SAME;
}

/** Every letter of a page at its place, by the PDF's own widths: the steps of PDF.js as it draws them. */
function lettersOf({ fnArray, argsArray, ops, font: fontOf, page, said }: PdfOrders): Letter[] {
  const letters: Letter[] = [];
  /** The parts of KrishnaUni, and whether Latin letters are themselves there: in some they only count the shapes. */
  const krishna = new Map<string, { read: ReturnType<typeof krishnaReader>; latin?: boolean }>();
  const parts: number[] = [];
  let part = 0;
  // A form has its own parts, and the file is read for the page's own only.
  const known = fnArray.filter(
    (fn) => fn === ops['beginMarkedContent'] || fn === ops['beginMarkedContentProps'],
  );
  const told = new Set<number>();
  const start = { at: matrixOf(page), font: '', size: 0, char: 0, word: 0, wide: 1, leading: 0, rise: 0 };
  let now = { ...start };
  const kept: (typeof now)[] = [];
  let text: Matrix = SAME;
  let [x, y, lineX, lineY] = [0, 0, 0, 0];
  let under = 0;
  const move = (dx: number, dy: number) => {
    x = lineX += dx;
    y = lineY += dy;
  };
  const show = (index: number, glyphs: readonly unknown[]) => {
    const font = fontOf(now.font);
    const [wide = 0.001, , , high = 0.001] = font?.fontMatrix ?? [];
    const size = Math.abs(now.size);
    const back = now.size < 0 ? -1 : 1;
    const at = over(now.at, text);
    const upright =
      Math.abs(at[1]) < 1e-3 &&
      Math.abs(at[2]) < 1e-3 &&
      at[0] * now.wide * back > 0 &&
      at[3] < 0 &&
      !font?.vertical;
    if (font?.data && /krishna/iu.test(font.name ?? '') && !krishna.has(now.font))
      krishna.set(now.font, { read: krishnaReader(font.data) });
    const shapes = krishna.get(now.font);
    const own = known.length === said.length ? parts.findLast((each) => said[each] !== undefined) : undefined;
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        x -= ((glyph * size) / 1000) * now.wide * back;
        continue;
      }
      if (!glyph || typeof glyph !== 'object' || !('unicode' in glyph)) continue;
      const { unicode, width, originalCharCode, fontChar = '', isSpace } = glyph as Glyph;
      const from = x;
      x += (width * size * wide + ((isSpace ? now.word : 0) + now.char) * back) * now.wide * back;
      const place = (along: number) => at[0] * along + at[2] * (y + now.rise) + at[4];
      // Joined Latin letters are the letters they are read as.
      const read = unicode.replace(/[\uFB00-\uFB06]/gu, (joined) => joined.normalize('NFKC'));
      const shape = own === undefined ? shapes?.read(fontChar) : undefined;
      if (shapes && shape && LATIN.test(unicode)) shapes.latin = shape === unicode && shapes.latin !== false;
      const words =
        own === undefined ? (shape ?? read) : told.has(own) ? '' : (said[own] ?? '').replace(/\s+/gu, ' ');
      if (own !== undefined) told.add(own);
      letters.push({
        text: words,
        start: place(from),
        end: place(from + width * size * wide * now.wide * back),
        baseline: at[1] * from + at[3] * (y + now.rise) + at[5],
        size: size * Math.abs(high * at[3]) * 1000,
        font: now.font,
        show: index,
        sure: upright && (!shapes || own !== undefined || !!shape || UNICODE.test(unicode)),
        said: own !== undefined,
        code: own === undefined && !shape ? originalCharCode : undefined,
        under,
        bare:
          own === undefined &&
          !shape &&
          (!unicode ||
            R_ABOVE.test(unicode) ||
            (unicode.length === 1 && originalCharCode === unicode.charCodeAt(0))),
      });
    }
  };
  for (const [index, fn] of fnArray.entries()) {
    const value = argsArray[index];
    const args: readonly unknown[] = Array.isArray(value) ? value : [];
    const [a, b] = [Number(args[0]), Number(args[1])];
    switch (fn) {
      case ops['save']:
        kept.push(now);
        break;
      case ops['beginGroup']:
      case ops['paintFormXObjectBegin']: {
        kept.push(now);
        const own =
          fn === ops['beginGroup'] ? (args[0] as { matrix?: unknown } | undefined)?.matrix : args[0];
        now = { ...now, at: over(now.at, matrixOf(own)) };
        break;
      }
      case ops['restore']:
      case ops['endGroup']:
      case ops['paintFormXObjectEnd']:
        now = kept.pop() ?? now;
        break;
      case ops['transform']:
        now = { ...now, at: over(now.at, matrixOf(args)) };
        break;
      case ops['beginText']:
        text = SAME;
        x = y = lineX = lineY = 0;
        break;
      case ops['setTextMatrix']:
        text = matrixOf(args.length === 6 ? args : args[0]);
        x = y = lineX = lineY = 0;
        break;
      case ops['moveText']:
        move(a, b);
        break;
      case ops['setLeadingMoveText']:
        now = { ...now, leading: b };
        move(a, b);
        break;
      case ops['nextLine']:
        move(0, now.leading);
        break;
      case ops['setLeading']:
        now = { ...now, leading: -a };
        break;
      case ops['setFont']:
        now = { ...now, font: String(args[0]), size: b };
        break;
      case ops['setGState']:
        for (const state of Array.isArray(args[0]) ? (args[0] as unknown[]) : [])
          if (Array.isArray(state) && state[0] === 'Font' && Array.isArray(state[1]))
            now = { ...now, font: String(state[1][0]), size: Number(state[1][1]) };
        break;
      case ops['setCharSpacing']:
        now = { ...now, char: a };
        break;
      case ops['setWordSpacing']:
        now = { ...now, word: a };
        break;
      case ops['setHScale']:
        now = { ...now, wide: a / 100 };
        break;
      case ops['setTextRise']:
        now = { ...now, rise: a };
        break;
      case ops['beginMarkedContent']:
      case ops['beginMarkedContentProps']:
        parts.push(part++);
        break;
      case ops['endMarkedContent']:
        parts.pop();
        break;
      case ops['showText']:
        show(index, Array.isArray(args[0]) ? (args[0] as unknown[]) : []);
        break;
      case ops['constructPath']:
        if (args[0] !== ops['endPath']) under += 1;
        break;
      default:
        if (PAINTS.some((name) => fn === ops[name])) under += 1;
    }
  }
  for (const letter of letters) {
    const shapes = krishna.get(letter.font);
    if (!shapes || !letter.bare) continue;
    letter.bare = false;
    letter.sure &&= !letter.text.trim() || (shapes.latin === true && LATIN.test(letter.text));
  }
  return letters;
}

const GUJARATI = {
  letter: '\\u0A95-\\u0AB9\\u0AF9',
  dot: '\\u0ABC',
  join: '\\u0ACD',
  sign: '\\u0ABE-\\u0ACC',
  over: '\\u0A81-\\u0A83',
  alone: '\\u0A85-\\u0A94\\u0ABD\\u0AD0\\u0AE0\\u0AE1',
  digit: '\\u0AE6-\\u0AEF',
};
const HINDI: typeof GUJARATI = {
  letter: '\\u0915-\\u0939\\u0958-\\u095F\\u0978-\\u097F',
  dot: '\\u093C',
  join: '\\u094D',
  sign: '\\u093E-\\u094C\\u094E\\u094F\\u0955-\\u0957\\u0962\\u0963',
  over: '\\u0900-\\u0903\\u0951-\\u0954',
  alone: '\\u0904-\\u0914\\u093D\\u0950\\u0960\\u0961\\u0970-\\u0977',
  digit: '\\u0966-\\u096F',
};
/** A word as the script writes it: a sign only after its letter, letters joined by the sign for it. One way each to read it, so a long one that is not written right is told as soon. */
const written = ({ letter, dot, join, sign, over, alone, digit }: typeof GUJARATI) =>
  new RegExp(
    `^(?:[${letter}]${dot}?(?:${join}[\\u200C\\u200D]?[${letter}]${dot}?)*(?:${join}[\\u200C\\u200D]?(?![${letter}])|[${sign}]{0,2}[${over}]{0,2})|[${alone}][${over}]{0,2}|[${digit}])+$`,
    'u',
  );
const WRITTEN = [written(GUJARATI), written(HINDI)];
const INDIAN = /[\u0900-\u0963\u0966-\u097F\u0A80-\u0AFF]/u;
const INDIAN_LETTER = /^[\u0915-\u0939\u0A95-\u0AB9]$/u;
/** Round and between words, in any script. */
const EDGE =
  /^[-–—•·…()[\]{}'"“”‘’«».,;:!?/|&*+=\u0964\u0965©®™°%₹$€£]*|[-–—•·…()[\]{}'"“”‘’«».,;:!?/|&*+=\u0964\u0965©®™°%₹$€£]*$/gu;
/** What may stand between two parts of a word. */
const BETWEEN = /[-–—./,:'’()\u200C\u200D]+/u;
const ADDRESS = /^(?:https?:|www\.|[\w.+-]+@)[\w@./?=&%#:+~-]+$/iu;

/** A letter that the PDF says nothing about comes as one of these. */
const NO_LETTER = /[\p{Cc}\p{Co}\uFFFD]/u;

/** Whether a word can be what is printed, by how words are written. */
export function likeAWord(word: string): boolean {
  if (NO_LETTER.test(word)) return false;
  const inner = word.replace(EDGE, '');
  if (!inner || ADDRESS.test(word)) return true;
  if (INDIAN.test(inner))
    return inner
      .split(BETWEEN)
      .every((part) => !part || /^\d+$/u.test(part) || WRITTEN.some((as) => as.test(part)));
  // Letters of old fonts: signs, and capitals, in the middle of what would be a word.
  return (
    !/[\p{L}\d][^\p{L}\p{M}\d\-–—./,:'’&@_+()×%°][\p{L}\d]/u.test(inner) &&
    !/\p{Ll}\p{Lu}\p{Ll}*\p{Lu}/u.test(inner)
  );
}
/** Latin letters without one vowel: an odd name in English, and every third word where they are the shapes of an old font. */
const NO_VOWEL = /^[^\p{L}]*[b-df-hj-np-tv-xzB-DF-HJ-NP-TV-XZ]{2,}[^\p{L}]*$/u;
const wordsOf = (text: string) => text.split(/\s+/u).filter(Boolean);

/** The sign that is written before its letters and read after them, and the r over letters that is read before them. */
const SHORT_I = /^[\u093F\u0ABF]$/u;
const R_ABOVE = /^(\u0930\u094D|\u0AB0\u0ACD)(\p{M}*)$/u;
const SIGN = /^\p{M}/u;
const JOINS = /[\u094D\u0ACD][\u200C\u200D]?$/u;
const GOES_WITH = /^[\u093C\u094D\u0ABC\u0ACD]/u;

/**
 * The letters as they are read. They are painted from left to right, so a short i comes before the letters it is read
 * after, and an r over letters comes after all that is painted with them. What a marked part names is right already.
 */
function asRead(letters: readonly Letter[]): Letter[] {
  const read: Letter[] = [];
  let waits: { sign: Letter; letters: number } | undefined;
  for (const [n, letter] of letters.entries()) {
    if (waits && waits.letters > 0 && !GOES_WITH.test(letter.text) && !JOINS.test(read.at(-1)?.text ?? '')) {
      read.push({ ...waits.sign, start: read.at(-1)?.end ?? 0, end: read.at(-1)?.end ?? 0 });
      waits = undefined;
    }
    const next = letters[n + 1];
    if (!letter.said && !waits && SHORT_I.test(letter.text) && next && next.start >= letter.start) {
      waits = { sign: letter, letters: 0 };
      continue;
    }
    const [, r, sign] = (letter.said ? null : R_ABOVE.exec(letter.text)) ?? [];
    if (r) {
      // No syllable has more parts than twelve.
      const first = Math.max(0, read.length - 12);
      let at = read.length - 1;
      while (at > first && SIGN.test(read[at]?.text ?? '')) at -= 1;
      while (at > first && JOINS.test(read[at - 1]?.text ?? '')) at -= 1;
      const base = read[at];
      const { start = letter.start } = base ?? {};
      const bare = letter.bare || !base || !INDIAN.test(base.text);
      read.splice(Math.max(0, at), 0, { ...letter, text: r, start, end: start, bare });
      if (sign) read.push({ ...letter, text: sign });
      continue;
    }
    // The sign's own place belongs to the letters it goes with, so no gap is seen where it was.
    const first = waits?.letters === 0 && waits.sign;
    if (waits) waits.letters += 1;
    read.push(first ? { ...letter, start: Math.min(letter.start, first.start) } : letter);
  }
  return waits ? [...read, waits.sign] : read;
}

/** A sign that stands with the letters before it, or what is left of joined letters that are named already. */
const stands = ({ text, said }: Letter) => SIGN.test(text) || (said && !text);

/**
 * Whether a letter goes on in a line: as large, on its baseline, and no wider a gap than between words. A sign over or
 * under letters, and what is left of joined ones that are named already, may stand higher, lower or further back.
 */
function goesOn(line: PdfLine, before: Letter, letter: Letter): boolean {
  const { size, start, baseline, under } = letter;
  const [away, back] = stands(letter) ? [1, 3] : [0.05, 0.2];
  return (
    under === before.under &&
    Math.abs(size - line.size) <= line.size * 0.02 &&
    Math.abs(baseline - line.baseline) <= line.size * away &&
    start - before.end >= -line.size * back &&
    start - before.end <= line.size * 0.7
  );
}

/** The lines of a page: a space is put where the PDF only left a gap. */
export function pdfLinesOf(orders: PdfOrders): PdfLine[] {
  const lines: PdfLine[] = [];
  /** What is of one font in a line. */
  const pieces: { line: PdfLine; font: string; text: string; bare: boolean }[] = [];
  /** Which places in its font an Indian letter has. */
  const places = new Map<string, { codes: Set<number>; lines: Set<PdfLine> }>();
  let before: Letter | undefined;
  for (const letter of asRead(lettersOf(orders))) {
    const { text, start, end, baseline, size, font, show, sure, bare, code } = letter;
    const blank = !text.trim();
    let line = lines.at(-1);
    if (!line || !before || !goesOn(line, before, letter)) {
      if (blank && !bare) continue;
      line = { letters: [], shows: [], text: '', start, end, baseline, size, sure: true };
      lines.push(line);
      before = letter;
    }
    let piece = pieces.at(-1);
    if (piece?.line !== line || piece.font !== font)
      pieces.push((piece = { line, font, text: '', bare: false }));
    const gap = start - before.end > size * 0.15 && !blank && !/\s$/u.test(line.text);
    for (const words of [gap ? ' ' : '', text]) {
      if (!words) continue;
      const last = line.letters.at(-1);
      if (last?.show === show) last.text += words;
      else line.letters.push({ text: words, show, font });
      line.text += words;
      piece.text += words;
    }
    if (!line.shows.includes(show)) line.shows.push(show);
    if (!sure) line.sure = false;
    if (bare && text !== ' ') piece.bare = true;
    if (code !== undefined && INDIAN_LETTER.test(text)) {
      const key = `${font} ${text}`;
      const place = places.get(key) ?? { codes: new Set(), lines: new Set() };
      places.set(key, { codes: place.codes.add(code), lines: place.lines.add(line) });
    }
    // A sign put under or over the letters before it takes no room of its own, whatever width its font gives it.
    const back = stands(letter) && start < before.end - size * 0.05;
    before = { ...letter, end: back ? before.end : Math.max(before.end, end) };
    if (!blank || !text) line.end = Math.max(line.end, before.end);
  }
  // Two shapes said to be one letter: one of them is joined ones, of which the PDF names only the first.
  for (const { codes, lines: own } of places.values())
    if (codes.size > 1) for (const line of own) line.sure = false;
  /** Fonts whose letters are Latin ones beyond doubt. */
  const plain = new Set<string>();
  for (const font of new Set(pieces.map((piece) => piece.font))) {
    const own = pieces.filter((piece) => piece.font === font);
    const words = own.flatMap(({ text }) => wordsOf(text));
    // An old font's words are Latin letters and signs: some look like words, and are none either.
    const old =
      words.filter((word) => !likeAWord(word)).length > words.length / 10 ||
      words.filter((word) => NO_VOWEL.test(word)).length > words.length / 3;
    const indian = words.some((word) => INDIAN.test(word));
    if (!old && !indian && words.length >= 20) plain.add(font);
    for (const { line, bare } of own) if (indian ? bare : old) line.sure = false;
  }
  for (const [at, line] of lines.entries()) {
    // What is odd in a plain font is a name: a product with capitals inside it, as a rule.
    const names = line.letters.every(({ font }) => plain.has(font));
    if (!wordsOf(line.text).every((word) => likeAWord(word) || (names && !NO_LETTER.test(word))))
      line.sure = false;
    const last = lines[at - 1];
    if (!last) continue;
    // A sign that stands by itself is missing somewhere: in the words painted before it, as a rule.
    if (SIGN.test(line.text)) last.sure = false;
    // Indian letters right beside or over others, and yet no line with them: a word is broken there.
    if (
      INDIAN.test(last.text + line.text) &&
      Math.abs(line.baseline - last.baseline) < line.size / 2 &&
      line.end > last.start &&
      line.start < last.end + line.size * 0.15
    )
      last.sure = line.sure = false;
  }
  return lines;
}
