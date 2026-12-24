import { SPEECH_LANGUAGES, type SpeechLanguage } from './speech';

/*
 * One word as an admin types it for captions, per language, and the small CSV file such words are kept in: Words Left
 * Out (shared/caption-clean/words.ts) checks, imports and exports its list with these. Live captions' own list of
 * names (alpha.22 to alpha.29) is gone; an old library keeps its row (migration 091).
 */

export interface CaptionWord {
  language: SpeechLanguage;
  /** As the captions show it: NFC, one space between its parts, a letter or a digit at each end. */
  word: string;
}

/** At most this many letters (code points) in one entry, and this many words. */
export const CAPTION_WORD_LETTERS = 40;
export const CAPTION_WORD_PARTS = 3;
/** The list's file is small: at most this many bytes are read. */
export const CAPTION_WORDS_FILE_BYTES = 256 * 1024;

export const CAPTION_WORD_LANGUAGE_NAMES: Readonly<Record<SpeechLanguage, string>> = Object.freeze({
  gu: 'Gujarati',
  hi: 'Hindi',
  sa: 'Sanskrit',
  en: 'English',
});

export type CheckedCaptionWord = { ok: true; word: string } | { ok: false; message: string };

/** Gujarati's and Hindi's joiners (ZWNJ, ZWJ): kept as typed, left out when comparing. */
const JOINERS = /[\u200c\u200d]/gu;
/** Hidden signs other than the joiners, and control characters. */
const HIDDEN = /[\p{Cc}\p{Cf}]/u;
/** A word's ends: a letter or a digit at its start, and a letter, a sign (a vowel sign, a virama) or a digit at its end. */
const STARTS = /^[\p{L}\p{N}]/u;
const ENDS = /[\p{L}\p{M}\p{N}]$/u;

const lettersIn = (text: string): number => Array.from(text).length;

/** A word as the admin typed it, as it is kept; or why it cannot be. */
export function checkCaptionWord(text: string): CheckedCaptionWord {
  const word = text.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (word === '') return { ok: false, message: 'Type a word or a name.' };
  if (HIDDEN.test(word.replace(JOINERS, '')))
    return { ok: false, message: 'Hidden characters are not kept.' };
  if (/[,"]/u.test(word)) return { ok: false, message: 'A comma or a double quote is not kept in a word.' };
  if (word.split(' ').length > CAPTION_WORD_PARTS)
    return { ok: false, message: 'At most three words in one entry.' };
  if (lettersIn(word) > CAPTION_WORD_LETTERS) return { ok: false, message: 'At most 40 letters.' };
  if (!STARTS.test(word) || !ENDS.test(word))
    return { ok: false, message: 'A word begins and ends with a letter or a digit.' };
  return { ok: true, word };
}

export const isCaptionLanguage = (value: unknown): value is SpeechLanguage =>
  (SPEECH_LANGUAGES as readonly unknown[]).includes(value);

/** The list as its file: UTF-8 with the byte-order mark (so a spreadsheet reads the letters right), a heading line. */
export function captionWordsCsv(words: readonly CaptionWord[]): string {
  const rows = words.map((w) => `${CAPTION_WORD_LANGUAGE_NAMES[w.language]},${w.word}\r\n`);
  return `\uFEFFLanguage,Word\r\n${rows.join('')}`;
}

const languageOf = (field: string): SpeechLanguage | null => {
  const name = field.trim().toLowerCase();
  for (const language of SPEECH_LANGUAGES)
    if (name === language || name === CAPTION_WORD_LANGUAGE_NAMES[language].toLowerCase()) return language;
  return null;
};

/** A field as a spreadsheet may have saved it: "in quotes". */
const unquoted = (field: string): string => {
  const f = field.trim();
  return f.length >= 2 && f.startsWith('"') && f.endsWith('"') ? f.slice(1, -1) : f;
};

/**
 * A list's file read, in either of two shapes. One word a line, "language,word" (Gujarati, Hindi, Sanskrit or
 * English, or gu, hi, sa, en), with or without the heading "Language,Word". Or a column for each language, named
 * in the first line ("Gujarati,Hindi,English", or one name alone over a plain list): each row one term in its
 * spellings, an empty cell passed over. Blank lines and lines starting with # are passed over; each line that cannot
 * be read is named, with why.
 */
export function readCaptionWordsCsv(text: string): {
  words: CaptionWord[];
  problems: { line: number; message: string }[];
} {
  const words: CaptionWord[] = [];
  const problems: { line: number; message: string }[] = [];
  const lines = text.replace(/^\uFEFF/u, '').split(/\r\n|\n|\r/u);
  /** The first line's languages, when it names a column for each. */
  let columns: SpeechLanguage[] | null = null;
  let first = true;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const fields = line.split(',').map(unquoted);
    const problem = (message: string) => problems.push({ line: i + 1, message });
    const add = (language: SpeechLanguage, word: string) => {
      const c = checkCaptionWord(word);
      if (c.ok) words.push({ language, word: c.word });
      else problem(c.message);
    };
    if (first) {
      first = false;
      if (fields.length === 2 && /^language$/iu.test(fields[0] ?? '') && /^word$/iu.test(fields[1] ?? ''))
        return;
      const named = fields.map(languageOf);
      if (named.every((l) => l !== null)) {
        columns = named;
        return;
      }
    }
    if (columns) {
      const own = columns;
      if (fields.length > own.length) {
        problem('More words than the first line has languages.');
        return;
      }
      fields.forEach((field, j) => {
        const language = own[j];
        if (language && field !== '') add(language, field);
      });
      return;
    }
    if (fields.length !== 2) {
      problem('A language, a comma, then the word.');
      return;
    }
    const language = languageOf(fields[0] ?? '');
    if (language === null) {
      problem('The language is not Gujarati, Hindi, Sanskrit or English.');
      return;
    }
    add(language, fields[1] ?? '');
  });
  return { words, problems };
}
