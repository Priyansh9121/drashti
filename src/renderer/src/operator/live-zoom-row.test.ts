import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IconButton } from '../ui/Button';
import { ZoomIn } from '../ui/icons';
import { NextBack } from './NextBack';

/*
 * The live zoom's buttons on Oops's line (alpha.27, the owner's review of 8 Dec, item 1: the empty room under Oops).
 * Under Next and Back they opened the time bars' kept room (68 px, PlayingBars) with no bar in it, the gap the owner
 * circled, whenever a picture was up. On Oops's line, at the ?'s 24 px beside Oops's 28, they take no room of their own:
 * nothing under them moves as they come and go, and no bar ever moves them. The kept room stays for the cued video's
 * Go and Cancel (their bar comes on Go).
 */

// The three files' own text (a renderer test reads no files: Vite hands them over).
const sources = import.meta.glob<string>(['./App.tsx', './LiveZoom.tsx', '../simple/SimpleApp.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const here = (file: string): string => {
  const text = sources[`./${file}`] ?? sources[file];
  if (text === undefined) throw new Error(`Not read: ${file}`);
  return text;
};

const tools = createElement('span', { 'data-testid': 'zoom-stand-in' });
const markup = (oops: boolean): string =>
  renderToStaticMarkup(createElement(NextBack, { platform: 'darwin', run: () => undefined, oops, tools }));

/** The line holding this test id: the opening tag of the nearest div before it, and what follows to its end. */
const lineOf = (html: string, testId: string): string => {
  const at = html.indexOf(`data-testid="${testId}"`);
  if (at < 0) throw new Error(`Not drawn: ${testId}`);
  return html.slice(html.lastIndexOf('<div', at));
};

describe("the live zoom's buttons on Oops's line", () => {
  it("Pro Mode: after Oops on its line (Oops stays its line's first), the line a width container", () => {
    const line = lineOf(markup(true), 'show-oops');
    expect(line).toMatch(/^<div class="[^"]*@container\/oops[^"]*">/u);
    expect(line.indexOf('data-testid="zoom-stand-in"')).toBeGreaterThan(
      line.indexOf('data-testid="show-oops"'),
    );
  });

  it('Simple Mode (no Oops): NextBack draws no line of its own for them', () => {
    const html = markup(false);
    expect(html).not.toContain('show-oops');
    expect(html).not.toContain('zoom-stand-in');
  });

  it('Pro Mode gives them to NextBack, not to the time bars’ kept room', () => {
    const source = here('App.tsx');
    expect(source).toMatch(/<NextBack[^>]*\btools=\{<LiveZoomControls \/>\}/u);
    expect(source).toMatch(/under=\{\s*<VideoCueStrip \/>\s*\}/u);
  });

  it('Simple Mode keeps them under the time bars, in their kept room, as before alpha.27 (rc1 review)', () => {
    // With no Oops line to hold them, a line of their own between Next and Back and the bars came with each picture
    // and pushed a playing sound's bar, its Pause, 30 px down (the owner's item 1: never moving live controls). Under
    // the bars, in the room the bars keep while they are up, a picture coming or going moves no bar and no button.
    const source = here('../simple/SimpleApp.tsx');
    expect(source).not.toMatch(/<NextBack[^>]*\btools=/u);
    expect(source).toMatch(/<PlayingBars[^>]*\bunder=\{<LiveZoomControls \/>\}/u);
  });

  it("each is 24 px, as the ?, under Oops's 28 px: the line never grows; the level only where it fits", () => {
    const source = here('LiveZoom.tsx');
    const zoom = source.slice(source.indexOf('export function LiveZoomControls'));
    expect(zoom.match(/<IconButton\b[^>]*?size="xs"/gu)?.length).toBe(4);
    expect(zoom).not.toMatch(/size="sm"/u);
    expect(zoom).toMatch(/data-testid="live-zoom-level"/u);
    // 18.75rem since Oops centred its words (alpha.27, ui-live11): Oops 106 px, the ?, Keep this zoom and the level.
    expect(zoom).toMatch(/@max-\[18\.75rem\]\/oops:hidden/u);
    const icon = renderToStaticMarkup(
      createElement(IconButton, { icon: ZoomIn, label: 'Zoom in', size: 'xs' }),
    );
    expect(icon).toMatch(/class="[^"]*\bh-6 w-6\b/u);
  });
});
