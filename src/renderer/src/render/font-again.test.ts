import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askAgainForFonts } from './font-again';

/* A font that did not come is asked for again while its page stands (alpha.31). */

const RANGE = 'U+A80-AFF';
const rule = (family: string, weight: string, file: string) =>
  Object.assign(new CSSFontFaceRule(), {
    style: {
      getPropertyValue: (name: string) =>
        ({
          'font-family': `"${family}"`,
          'font-weight': weight,
          'font-style': 'normal',
          'unicode-range': RANGE,
          src: `url("./${file}.woff2") format("woff2"), url("./${file}.woff") format("woff")`,
        })[name] ?? '',
    },
  });

describe('a font that did not come', () => {
  let asked: { at: number; file: string }[];
  let comesAt: number;
  let changing: boolean;
  let added: string[];
  let heard: number;
  const face = (family: string, weight: string, status: string) => ({
    family: `"${family}"`,
    weight,
    style: 'normal',
    unicodeRange: RANGE,
    display: 'swap',
    status,
  });

  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
    [asked, comesAt, changing, added, heard] = [[], 0, false, [], 0];
    vi.stubGlobal(
      'CSSFontFaceRule',
      class {
        readonly type = 5;
      },
    );
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(
          readonly family: string,
          readonly file: string,
          readonly says: { weight: string },
        ) {}
        load() {
          asked.push({ at: Date.now(), file: this.file });
          return Date.now() >= comesAt ? Promise.resolve(this) : Promise.reject(new Error('network'));
        }
      },
    );
    const faces = [face('Noto Sans', '500', 'loaded'), face('Noto Sans Gujarati', '500', 'error')];
    vi.stubGlobal('document', {
      baseURI: 'http://drashti.test/stage',
      styleSheets: [
        {
          href: 'http://drashti.test/assets/app.css',
          cssRules: [
            rule('Noto Sans Gujarati', '400', 'gu-400'),
            rule('Noto Sans Gujarati', '500', 'gu-500'),
          ],
        },
      ],
      querySelector: (what: string) => (what === '[data-transition]' && changing ? {} : null),
      fonts: {
        [Symbol.iterator]: () => faces[Symbol.iterator](),
        add: (fresh: { family: string; says: { weight: string } }) =>
          added.push(`${fresh.family} ${fresh.says.weight}`),
        dispatchEvent: (event: Event) => (heard += event.type === 'loadingdone' ? 1 : 0),
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is asked for after 2, 10 and 30 s, then each minute, from its own rule, and no more once it is there', async () => {
    comesAt = 160_000;
    askAgainForFonts();
    askAgainForFonts();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(asked.map(({ at }) => at)).toEqual([2000, 12_000, 42_000, 102_000, 162_000]);
    expect(new Set(asked.map(({ file }) => file))).toEqual(
      new Set(['url("http://drashti.test/assets/gu-500.woff2")']),
    );
    expect(added).toEqual(['Noto Sans Gujarati 500']);
    expect(heard, 'what fitted its words is told').toBe(1);
  });

  it('is put in only once no slide is changing', async () => {
    changing = true;
    askAgainForFonts();
    await vi.advanceTimersByTimeAsync(9000);
    expect(asked).toHaveLength(1);
    expect(added).toEqual([]);
    changing = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(added).toHaveLength(1);
  });
});
