import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { endWindow, freshWindow } from '../../help/fresh-window';

async function drawn(platform: 'win32' | 'darwin') {
  freshWindow('pro', false);
  vi.stubGlobal('navigator', {
    userAgent: platform === 'win32' ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' : 'Mozilla/5.0 (Macintosh)',
  });
  vi.doMock('../../engine/engine-store', () => ({
    useEngine: (select: (s: unknown) => unknown) =>
      select({ state: { videoCue: { id: 'cue', label: 'Clip', required: [], ready: [] } } }),
  }));
  const { Gallery } = await import('../../gallery/Gallery');
  const { VideoCueStrip } = await import('./VideoCueStrip');
  return {
    gallery: renderToStaticMarkup(createElement(Gallery)),
    cue: renderToStaticMarkup(createElement(VideoCueStrip)),
  };
}

afterEach(() => {
  vi.doUnmock('../../engine/engine-store');
  endWindow();
});

it('shows Windows modifier and shortcut labels in the gallery and cued video strip', async () => {
  const { gallery, cue } = await drawn('win32');
  expect(gallery).toMatch(/<kbd[^>]*>Ctrl\+Shift\+S<\/kbd>/u);
  expect(gallery).not.toContain('⌘');
  expect(cue).toContain('title="Go cued video (Ctrl+Enter)"');
  expect(cue).toContain('aria-keyshortcuts="Control+Enter"');
  expect(cue).not.toContain('⌘');
});
