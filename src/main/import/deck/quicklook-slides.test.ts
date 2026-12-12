import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  quickLookLayout,
  quickLookMayLoad,
  quickLookShow,
  quickLookSlideSize,
  quickLookWebPreferences,
} from './quicklook-slides';

/*
 * alpha.28: each slide of a Quick Look page drawn as a picture in a hidden window of its own, with no script at all
 * (its page's or Drashti's): the slides laid out and shown one at a time by style sheets alone, and nothing loaded
 * from outside the preview's own folder.
 */

describe('a Quick Look page’s slides, drawn without a script', () => {
  it('reads the slides’ size from the page’s own style sheet, as OfficeImport writes it (10 Dec 2026)', () => {
    expect(
      quickLookSlideSize('<style>.slide, div.loading-slide { width: 960; height: 540;}</style>'),
    ).toEqual({
      width: 960,
      height: 540,
    });
    expect(
      quickLookSlideSize('<style>div.slide, div.loading-slide { width: 720px; height: 540px;}</style>'),
    ).toEqual({
      width: 720,
      height: 540,
    });
    // As deck13's page (10 Dec 2026): a rule that only places the slides comes first.
    expect(
      quickLookSlideSize(
        '<style>.slide\n{\nposition:relative;\n}</style><style>div.slide, div.loading-slide { width: 960; height: 540;}</style>',
      ),
    ).toEqual({ width: 960, height: 540 });
    expect(quickLookSlideSize('<style>p { width: 960; }</style>')).toBeNull();
    expect(quickLookSlideSize('<style>div.slide { width: 0; height: 540;}</style>')).toBeNull();
  });

  it('lays every slide at the top left at the picture’s scale, hidden, and shows one alone', () => {
    const layout = quickLookLayout(2);
    expect(layout).toContain('div.slide{');
    expect(layout).toContain('zoom:2');
    expect(layout).toContain('visibility:hidden');
    expect(layout).toContain('div.loading-slide{display:none');
    expect(quickLookShow(0)).toBe('div.slide:nth-child(1 of div.slide){visibility:visible!important}');
    expect(quickLookShow(12)).toBe('div.slide:nth-child(13 of div.slide){visibility:visible!important}');
  });

  it('loads only files of the preview’s own folder', () => {
    const folder = join('/', 'placeholder', 'work', 'Deck.pptx.qlpreview');
    const own = (name: string) => pathToFileURL(join(folder, name)).href;
    expect(quickLookMayLoad(own('Drashti.html'), folder)).toBe(true);
    expect(quickLookMayLoad(own('Attachment1.png'), folder)).toBe(true);
    expect(quickLookMayLoad(pathToFileURL(join(folder, '..', 'secret.png')).href, folder)).toBe(false);
    expect(quickLookMayLoad(pathToFileURL(`${folder}-other/a.png`).href, folder)).toBe(false);
    expect(quickLookMayLoad(`file://${folder}/..%2Fsecret.png`, folder)).toBe(false);
    expect(quickLookMayLoad('https://example.invalid/a.png', folder)).toBe(false);
    expect(quickLookMayLoad('data:image/png;base64,AAAA', folder)).toBe(false);
    expect(quickLookMayLoad('not a url', folder)).toBe(false);
  });

  it('draws in a window with no script, no preload, sandboxed, in a session of its own', () => {
    const prefs = quickLookWebPreferences('quicklook-placeholder');
    expect(prefs).toMatchObject({
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      partition: 'quicklook-placeholder',
      offscreen: true,
    });
    expect(prefs).not.toHaveProperty('preload');
    expect(prefs.partition?.startsWith('persist:')).toBe(false);
  });
});
