import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptionWord } from '../../shared/captions/caption-words';
import { cleanPhraseKey } from '../../shared/caption-clean/key';
import type { VideoCaptionTrack } from '../../shared/captions/video-captions';
import { captionCleanHash, CaptionCleanService, type CaptionCleanList } from './caption-clean-service';

/*
 * Words left out of captions in the main process (alpha.24, QA24-CAPCLEAN-1): Drashti's own list (hashes only), the
 * admin's words and, in tests, a placeholder list; each cue of a video's captions shown on the screens with them left
 * out; never a word in a log line. Invented placeholder words only, never a real bad word.
 */

const hash = (word: string): string => captionCleanHash(cleanPhraseKey(word));
/** Drashti's own list in this test: placeholder words, as hashes, as the real list holds them. */
const OWN: CaptionCleanList = {
  gu: [],
  hi: [hash('ढ़ुम्पक'), hash('dhumpak')],
  sa: [],
  en: [hash('zqvorn'), hash('vexmor quill')],
};
/** Every placeholder word this file uses as a bad word, for the log checks. */
const WORDS = [
  'zqvorn',
  'vexmor',
  'quill',
  'ढ़ुम्पक',
  'ढुंपक',
  'dhumpak',
  'ठंगोप',
  'ઠંગોપ',
  'flimbat',
  'qelmar',
];

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'drashti-caption-clean-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function setup(o: { words?: CaptionWord[]; testWords?: string[]; hash?: (key: string) => string } = {}) {
  let stored: CaptionWord[] = o.words ?? [];
  const logs: string[] = [];
  const listChanges: number[] = [];
  const picks: { open: string | null; save: string | null } = { open: null, save: null };
  const clean = new CaptionCleanService({
    repo: {
      get: () => stored,
      set: (words) => {
        stored = [...words];
      },
    },
    own: OWN,
    ...(o.testWords ? { testWords: o.testWords } : {}),
    ...(o.hash ? { hash: o.hash } : {}),
    pickImport: () => Promise.resolve(picks.open),
    pickExport: () => Promise.resolve(picks.save),
    listChanged: () => listChanges.push(listChanges.length + 1),
    log: {
      info: (m) => logs.push(m),
      warn: (m) => logs.push(m),
    },
  });
  return { clean, logs, picks, listChanges, stored: () => stored };
}

/** A video's caption track (a file beside it), as the library keeps it. */
function track(texts: string[]): VideoCaptionTrack {
  return {
    id: 'placeholder-track',
    language: 'en',
    automatic: true,
    name: 'English (automatic)',
    cues: texts.map((text, i) => ({ startMs: i * 1_000, endMs: i * 1_000 + 900, text })),
  };
}
/** One cue as the screens show it, or null when nothing of it is left. */
const shown = (clean: CaptionCleanService, text: string): string | null =>
  clean.track(track([text]))?.cues[0]?.text ?? null;

describe('a caption with bad words left out', () => {
  it('leaves Drashti’s own words out, and a closing mark moves onto the word before', () => {
    const { clean } = setup();
    expect(shown(clean, 'alpha zqvorn beta.')).toBe('alpha beta.');
    expect(shown(clean, 'alpha zqvorn.')).toBe('alpha.');
  });

  it('leaves out an entry of two words, a Latin spelling, and a word in the other Indian script', () => {
    const { clean } = setup();
    expect(shown(clean, 'alpha vexmor quill beta')).toBe('alpha beta');
    expect(shown(clean, 'नमूना dhumpak')).toBe('नमूना');
    expect(shown(clean, 'નમૂનો ઢુમ્પક')).toBe('નમૂનો');
    expect(shown(clean, 'नमूना ढुंपक')).toBe('नमूना');
  });

  it('passes a caption with nothing to leave out on as it came', () => {
    const { clean } = setup();
    const t = track(['alpha zqvornish beta', 'beta  zqvornish']);
    expect(clean.track(t)).toBe(t);
  });

  it('leaves out the admin’s own words, whichever language they were added in', () => {
    const { clean } = setup();
    const set = clean.set([
      { language: 'gu', word: 'ઠંગોપ' },
      { language: 'en', word: 'Qelmar' },
    ]);
    expect(set.ok).toBe(true);
    expect(shown(clean, 'नमूना ठंगोप')).toBe('नमूना');
    expect(shown(clean, 'alpha QELMAR beta')).toBe('alpha beta');
    // Taken off the list: shown again.
    clean.set([{ language: 'en', word: 'Qelmar' }]);
    expect(shown(clean, 'नमूना ठंगोप')).toBe('नमूना ठंगोप');
  });

  it('leaves out the test switch’s placeholder words as Drashti’s own', () => {
    const { clean } = setup({ testWords: ['flimbat'] });
    expect(shown(clean, 'alpha Flimbat beta')).toBe('alpha beta');
  });

  it('leaves words out of every line and across a line break; a line left empty goes; nothing left shows nothing', () => {
    const { clean } = setup();
    expect(shown(clean, 'alpha vexmor\nquill beta')).toBe('alpha\nbeta');
    expect(shown(clean, 'zqvorn.\nbeta')).toBe('beta');
    expect(shown(clean, 'पहला ढ़ुम्पक नमूना')).toBe('पहला नमूना');
    expect(shown(clean, 'zqvorn')).toBeNull();
    expect(shown(clean, 'zqvorn\ndhumpak')).toBeNull();
  });
});

describe('the admin’s list', () => {
  it('keeps each word checked, per language in the admin’s order, a repeat (by key) or anything past 200 left out', () => {
    const { clean, stored } = setup();
    const result = clean.set([
      { language: 'gu', word: '  ઠંગોપ ' },
      { language: 'hi', word: 'ठंगोप' },
      { language: 'gu', word: 'ઠઁગોપ' },
      { language: 'en', word: 'Qelmar, Velmorin' },
      { language: 'en', word: 'Qelmar' },
      { language: 'en', word: 'QELMAR' },
    ]);
    expect(result.view.words).toEqual([
      { language: 'gu', word: 'ઠંગોપ' },
      { language: 'hi', word: 'ठंगोप' },
      { language: 'en', word: 'Qelmar' },
    ]);
    expect(stored()).toEqual(result.view.words);
    const many = Array.from({ length: 205 }, (_, i) => ({
      language: 'en' as const,
      word: `Qelmar${String(i)}`,
    }));
    expect(clean.set(many).view.words).toHaveLength(200);
  });

  it('says how many words Drashti’s own list has per language, never the words', () => {
    const { clean } = setup();
    const view = clean.view();
    expect(view.own).toEqual({ gu: 0, hi: 2, sa: 0, en: 2 });
    expect(JSON.stringify(view)).not.toMatch(/zqvorn|dhumpak|vexmor/u);
  });

  it('imports and exports Caption Words’ CSV file', async () => {
    const { clean, picks } = setup();
    const file = join(folder, 'words.csv');
    writeFileSync(
      file,
      'Language,Word\nGujarati,ઠંગોપ\nFrench,Velmorin\nEnglish,Qelmar\nEnglish,qelmar\n',
      'utf8',
    );
    picks.open = file;
    const imported = await clean.importFile();
    expect(imported.view.words).toEqual([
      { language: 'gu', word: 'ઠંગોપ' },
      { language: 'en', word: 'Qelmar' },
    ]);
    expect(imported.message).toBe(
      'Added 2 words. 1 word was in the list already. 1 line could not be read; line 3: The language is not Gujarati, Hindi, Sanskrit or English.',
    );
    const saved = join(folder, 'out.csv');
    picks.save = saved;
    const exported = await clean.exportFile();
    expect(exported).toMatchObject({ ok: true, message: 'Saved 2 words.' });
    expect(readFileSync(saved, 'utf8')).toBe('\ufeffLanguage,Word\r\nGujarati,ઠંગોપ\r\nEnglish,Qelmar\r\n');
    // Cancelled: nothing changes, nothing said.
    picks.open = null;
    expect((await clean.importFile()).message).toBeNull();
    // Not a file it can read.
    picks.open = join(folder, 'missing.csv');
    expect(await clean.importFile()).toMatchObject({
      ok: false,
      message: 'That file could not be read. Check it and try again.',
    });
  });
});

describe('the words themselves', () => {
  it('never reach a log line, whatever happens', async () => {
    const console_ = [
      vi.spyOn(console, 'log').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
      vi.spyOn(console, 'info').mockImplementation(() => undefined),
    ];
    try {
      const { clean, logs, picks } = setup({ testWords: ['flimbat'] });
      clean.set([{ language: 'en', word: 'Qelmar' }]);
      const file = join(folder, 'words.csv');
      writeFileSync(file, 'English,Flimbat\nEnglish,Qelmar\nKlingon,zqvorn\n', 'utf8');
      picks.open = file;
      await clean.importFile();
      picks.save = join(folder, 'out.csv');
      await clean.exportFile();
      picks.save = join(folder, 'no-such-folder', 'out.csv');
      await clean.exportFile();
      for (const text of [
        'alpha zqvorn beta',
        'vexmor quill',
        'नमूना ढ़ुम्पक',
        'qelmar flimbat dhumpak',
        'zqvorn ठंगोप',
      ])
        shown(clean, text);
      const failing = setup({
        hash: () => {
          throw new Error('zqvorn');
        },
      });
      shown(failing.clean, 'alpha zqvorn');
      const said = [
        ...logs,
        ...failing.logs,
        ...console_.flatMap((spy) => spy.mock.calls.map((call) => call.map(String).join(' '))),
      ];
      expect(logs.length).toBeGreaterThan(0);
      for (const line of said) {
        const low = line.toLowerCase();
        for (const word of WORDS) {
          expect(low, line).not.toContain(word.toLowerCase());
          expect(low, line).not.toContain(hash(word));
        }
      }
    } finally {
      for (const spy of console_) spy.mockRestore();
    }
  });
});

describe('Main’s memory (review F3)', () => {
  it('keeps no caption that had words left out', () => {
    const { clean } = setup();
    const kept = track(['alpha zqvorn beta', 'gamma zqvorn']);
    expect(clean.track(kept)?.cues.map((cue) => cue.text)).toEqual(['alpha beta', 'gamma']);
    const held = JSON.stringify(clean, (_key, value: unknown) =>
      value instanceof Set || value instanceof Map ? [...(value as Iterable<unknown>)] : value,
    );
    expect(held).not.toMatch(/zqvorn/u);
  });
});

describe('a video’s caption file, as the screens show it (the owner: "Yes, clean them too")', () => {
  it('leaves the words out of each cue, keeps its lines and times, and drops a cue left with nothing', () => {
    const { clean } = setup();
    const t = track([
      'alpha zqvorn beta',
      'zqvorn',
      'gamma\nvexmor quill delta',
      'नमूना ढ़ुम्पक।',
      'epsilon',
    ]);
    const out = clean.track(t);
    expect(out?.cues).toEqual([
      { startMs: 0, endMs: 900, text: 'alpha beta' },
      { startMs: 2_000, endMs: 2_900, text: 'gamma\ndelta' },
      { startMs: 3_000, endMs: 3_900, text: 'नमूना।' },
      { startMs: 4_000, endMs: 4_900, text: 'epsilon' },
    ]);
    expect(out?.cues[3]).toBe(t.cues[4]);
    expect({ ...out, cues: [] }).toEqual({ ...t, cues: [] });
    expect(clean.track(null)).toBeNull();
  });

  it('gives the same track back while the track and the lists are unchanged, a new one after the list changes', () => {
    const { clean, listChanges } = setup();
    const t = track(['alpha qelmar beta', 'gamma']);
    const clean1 = clean.track(t);
    expect(clean.track(t)).toBe(clean1);
    expect(clean1).toBe(t);
    clean.set([{ language: 'en', word: 'Qelmar' }]);
    expect(listChanges).toEqual([1]);
    const clean2 = clean.track(t);
    expect(clean2).not.toBe(clean1);
    expect(clean2?.cues.map((c) => c.text)).toEqual(['alpha beta', 'gamma']);
    expect(clean.track(t)).toBe(clean2);
  });

  it('shows no cue that cannot be checked', () => {
    const { clean, logs } = setup({
      hash: () => {
        throw new Error('Placeholder failure');
      },
    });
    expect(clean.track(track(['alpha', 'beta']))?.cues).toEqual([]);
    expect(shown(clean, 'alpha zqvorn')).toBeNull();
    // Said once in the log, without a word.
    expect(logs).toEqual(['Words left out of captions: a caption could not be checked, so it is not shown.']);
  });
});

describe('a key’s hash', () => {
  it('is SHA-256 of Drashti’s prefix and the key, in lower-case hex', () => {
    expect(captionCleanHash('zqvorn')).toBe(
      '2593729c03fcfe0c513c98ba8b9693beb408f03829ebe46336c8c57a9cf53967',
    );
    expect(captionCleanHash('vexmor quill')).toBe(
      'ffb02afe17ef4ef9e54799abb63a8e09862c4fd53b3a91805649e7c435a05fb9',
    );
  });
});
