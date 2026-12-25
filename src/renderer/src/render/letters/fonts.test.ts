import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOWER_THIRD_FONT_CHOICES } from '../../../../shared/lower-thirds/templates/lower-third-fonts';
import { LANG_FONT_STACK } from './fonts';

/* The font stacks (Sessions 31–36, I18N-7). */

describe('font stacks', () => {
  it('have both Indian scripts wherever words in them can be, after Latin so Latin letters stay as they were', () => {
    const fonts = (stack: string) => stack.split(', ').map((f) => f.replace(/'/gu, ''));
    for (const lang of ['en', 'default', 'gu', 'sa-gu', 'hi', 'sa'] as const) {
      const list = fonts(LANG_FONT_STACK[lang]);
      expect(list, lang).toContain('Noto Sans Gujarati');
      expect(list, lang).toContain('Noto Sans Devanagari');
    }
    expect(fonts(LANG_FONT_STACK.gu)).toEqual([
      'Noto Sans Gujarati',
      'Noto Sans',
      'Noto Sans Devanagari',
      'sans-serif',
    ]);
    expect(fonts(LANG_FONT_STACK.hi)).toEqual([
      'Noto Sans Devanagari',
      'Noto Sans',
      'Noto Sans Gujarati',
      'sans-serif',
    ]);
    expect(fonts(LANG_FONT_STACK.translit)).toEqual(['Noto Sans', 'sans-serif']);
  });
});

/*
 * What a page's start asks for (Session 55, after the Performance check of 30 Oct 2026: an output's first frame after a
 * crash came 9.1 s after the start on CI's Windows, against alpha.13's 3.6 s). An output, the stream's page and the
 * LIVE picture wait for Drashti's own Noto fonts before they draw (preloadFonts); the Lower Thirds studio's 50 faces
 * (Part 16) are asked for only once the page has drawn, by the page (preloadStudioFonts), never with its start.
 */
describe('fonts at a page’s start', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** A page from the app's files (one of Drashti's own windows) or served to a phone, and the fonts it asks for. */
  function page(protocol: 'file:' | 'http:'): string[] {
    const asked: string[] = [];
    vi.stubGlobal('location', { protocol });
    vi.stubGlobal('document', {
      fonts: {
        addEventListener: () => undefined,
        load: (font: string) => {
          asked.push(font);
          return Promise.resolve([]);
        },
      },
    });
    return asked;
  }
  const familyOf = (font: string) => /"([^"]+)"/u.exec(font)?.[1] ?? '';
  const STUDIO = LOWER_THIRD_FONT_CHOICES.filter((c) => c.bundled === 'studio');

  it('waits for Drashti’s own Noto fonts, each weight, and asks for none of the Lower Thirds studio’s', async () => {
    const asked = page('file:');
    const { BUNDLED_FAMILIES, BUNDLED_WEIGHTS, preloadFonts } = await import('./fonts');
    // Waited for as a page waits for it: whatever it does once its fonts are in has been done.
    await preloadFonts();
    expect(asked).toHaveLength(BUNDLED_FAMILIES.length * BUNDLED_WEIGHTS.length);
    expect(new Set(asked.map(familyOf))).toEqual(new Set(BUNDLED_FAMILIES));
  });

  it('a font that does not come keeps nothing back: the page draws once the others are in', async () => {
    page('http:');
    const others: string[] = [];
    vi.stubGlobal('document', {
      fonts: {
        addEventListener: () => undefined,
        load: async (font: string) => {
          if (font === '500 48px "Noto Sans Gujarati"') throw new Error('A network error occurred.');
          await new Promise((resolve) => setTimeout(resolve, 5));
          others.push(font);
          return [];
        },
      },
    });
    const { BUNDLED_FAMILIES, BUNDLED_WEIGHTS, preloadFonts } = await import('./fonts');
    await preloadFonts();
    expect(others).toHaveLength(BUNDLED_FAMILIES.length * BUNDLED_WEIGHTS.length - 1);
  });

  // Safari's engine: one lost request, and a stage tablet stood at "Connecting to Drashti…" for good.
  it.each([
    ['tries its second file only when asked again', 2, 1000],
    ['neither comes nor fails', Infinity, 10_000],
  ])('a font that %s keeps the page back no longer than that', async (_, comesAtAsking, expected) => {
    vi.useFakeTimers({ now: 0 });
    page('http:');
    let asked = 0;
    let come: () => void = () => undefined;
    const lost = new Promise<void>((resolve) => (come = resolve));
    vi.stubGlobal('document', {
      fonts: {
        addEventListener: () => undefined,
        load: (font: string) => {
          if (font !== '500 48px "Noto Sans Gujarati"') return Promise.resolve([]);
          if (++asked === comesAtAsking) come();
          return lost;
        },
      },
    });
    const { preloadFonts } = await import('./fonts');
    const ready = preloadFonts().then(() => Date.now());
    await vi.advanceTimersByTimeAsync(60_000);
    vi.useRealTimers();
    expect(await ready).toBe(expected);
  });

  it('the operator window’s first draw waits for fewer: Hindi only in the weight its small slides are drawn in', async () => {
    const asked = page('file:');
    const { preloadFirstFonts } = await import('../../operator/start/first-fonts');
    preloadFirstFonts();
    expect(new Set(asked.map((font) => `${font.slice(0, 3)} ${familyOf(font)}`))).toEqual(
      new Set([
        ...['400', '500', '700'].flatMap((w) => [`${w} Noto Sans`, `${w} Noto Sans Gujarati`]),
        '500 Noto Sans Devanagari',
      ]),
    );
  });

  it('the studio’s fonts once the page asks (it has drawn): every face of every studio choice, once', async () => {
    const asked = page('file:');
    const { preloadStudioFonts } = await import('./studio-fonts');
    preloadStudioFonts();
    preloadStudioFonts();
    // One at a time (a21): all of them once the last has come.
    const total = STUDIO.reduce((n, c) => n + c.families.length * c.weights.length, 0);
    await vi.waitFor(() => {
      expect(asked).toHaveLength(total);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked).toHaveLength(total);
    expect(new Set(asked.map(familyOf))).toEqual(new Set(STUDIO.flatMap((c) => c.families)));
  });

  it('Drashti’s own fonts whole before the studio’s, in the operator window: what no word has asked for yet, together', async () => {
    const asked: string[] = [];
    const face = (family: string, status: string) => ({
      family,
      status,
      load: () => {
        asked.push(`the rest of ${family}`);
        return Promise.resolve();
      },
    });
    vi.stubGlobal('location', { protocol: 'file:' });
    vi.stubGlobal('document', {
      fonts: {
        addEventListener: () => undefined,
        load: (font: string) => {
          asked.push(familyOf(font));
          return Promise.resolve([]);
        },
        *[Symbol.iterator]() {
          yield face('Noto Sans', 'loaded');
          yield face('Noto Sans', 'unloaded');
          yield face('"Noto Sans Gujarati"', 'unloaded');
          yield face('Mukta', 'unloaded');
        },
      },
    });
    const { BUNDLED_FAMILIES, BUNDLED_WEIGHTS, preloadWholeFonts } = await import('./fonts');
    const { preloadStudioFonts } = await import('./studio-fonts');
    preloadStudioFonts(preloadWholeFonts);
    const total = STUDIO.reduce((n, c) => n + c.families.length * c.weights.length, 0);
    const own = BUNDLED_FAMILIES.length * BUNDLED_WEIGHTS.length;
    await vi.waitFor(() => {
      expect(asked).toHaveLength(own + 2 + total);
    });
    expect(asked.slice(own, own + 2)).toEqual(['the rest of Noto Sans', 'the rest of "Noto Sans Gujarati"']);
    expect(asked.slice(own + 2)).not.toContain('Noto Sans');
  });

  it('should Drashti’s own not all come, the studio’s are asked for all the same', async () => {
    const asked = page('file:');
    const { preloadStudioFonts } = await import('./studio-fonts');
    preloadStudioFonts(() => Promise.reject(new Error('Placeholder face that could not be read')));
    await vi.waitFor(() => {
      expect(asked).toHaveLength(STUDIO.reduce((n, c) => n + c.families.length * c.weights.length, 0));
    });
  });

  it('asks for the studio’s faces one at a time, the next once the last has come (or failed) and the page is idle (a21: all at once, their loads held the operator window ~0.4 s just after its first show, and a live Next waited)', async () => {
    const waiting: { font: string; settle: (ok: boolean) => void }[] = [];
    const idle: (() => void)[] = [];
    vi.stubGlobal('location', { protocol: 'file:' });
    vi.stubGlobal('document', {
      fonts: {
        addEventListener: () => undefined,
        load: (font: string) =>
          new Promise<never[]>((resolve, reject) => {
            waiting.push({
              font,
              settle: (ok) => {
                if (ok) resolve([]);
                else reject(new Error('Placeholder face that could not be read'));
              },
            });
          }),
      },
    });
    vi.stubGlobal('requestIdleCallback', (callback: () => void) => idle.push(callback));
    const runIdle = () => {
      for (let callback = idle.shift(); callback; callback = idle.shift()) callback();
    };
    const total = STUDIO.reduce((n, c) => n + c.families.length * c.weights.length, 0);
    const { preloadStudioFonts } = await import('./studio-fonts');
    preloadStudioFonts();
    const asked: string[] = [];
    for (let came = 0; came < total; came++) {
      runIdle();
      expect(
        waiting.map((w) => w.font),
        `faces asked for at once, ${String(came)} come`,
      ).toHaveLength(1);
      const face = waiting.shift();
      if (!face) break;
      asked.push(face.font);
      // Now and then one cannot be read: the next comes all the same.
      face.settle(came % 7 !== 3);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(waiting, 'nothing more is asked for until the page is idle').toHaveLength(0);
    }
    runIdle();
    expect(waiting).toHaveLength(0);
    expect(new Set(asked).size).toBe(total);
    expect(new Set(asked.map(familyOf))).toEqual(new Set(STUDIO.flatMap((c) => c.families)));
  });

  it('a page served to a phone or a browser asks for none of them: each loads when its words need it', async () => {
    const asked = page('http:');
    const { preloadStudioFonts } = await import('./studio-fonts');
    preloadStudioFonts();
    expect(asked).toEqual([]);
  });
});
