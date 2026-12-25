import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IconButton } from '../../ui/buttons/Button';
import { ZoomIn } from '../../ui/drawing/icons';
import { NextBack } from '../keys/NextBack';

/*
 * The live zoom's buttons at the end of the LIVE word's line, in both modes (alpha.31). They were on the Up next line in
 * Pro Mode, where they left "Nothing next · Choose a row" cut to "Nothing n…", and under the time bars in Simple Mode,
 * where they opened the bars' kept room (68 px) with no bar in it while the tools at the column's foot were cut: the
 * gap the owner had circled in Pro Mode on 8 Dec (alpha.27, item 1). The LIVE word's line is always there and has the
 * room, so they take none of their own: nothing moves as they come and go, and no bar ever moves them. The kept room
 * stays for the cued video's Go and Cancel (their bar comes on Go).
 */

// The files' own text (a renderer test reads no files: Vite hands them over).
const sources = import.meta.glob<string>(
  [
    './LivePreview.tsx',
    './LiveZoom.tsx',
    '../keys/NextBack.tsx',
    './PersistentLive.tsx',
    '../../simple/SimpleApp.tsx',
    '../layout/columns/ArrangementLive.tsx',
    '../layout/columns/ArrangementLiveTools.tsx',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);
const here = (file: string): string => {
  const text = sources[`./${file}`] ?? sources[file];
  if (text === undefined) throw new Error(`Not read: ${file}`);
  return text;
};

const markup = (oops: boolean): string =>
  renderToStaticMarkup(createElement(NextBack, { platform: 'darwin', run: () => undefined, oops }));

/** The line holding this test id: the opening tag of the nearest div before it, and what follows to its end. */
const lineOf = (html: string, testId: string): string => {
  const at = html.indexOf(`data-testid="${testId}"`);
  if (at < 0) throw new Error(`Not drawn: ${testId}`);
  return html.slice(html.lastIndexOf('<div', at));
};

describe("the live zoom's buttons at the end of the LIVE word's line", () => {
  it('both modes: LIVE itself has them, whose line is always there, above the mode switch', () => {
    expect(here('PersistentLive.tsx')).toMatch(
      /<LivePreview oops=\{<LiveZoomControls className="ml-auto" \/>\} \/>/u,
    );
  });

  it('Up next has its line to itself: its picture, then its words', () => {
    const line = lineOf(markup(true), 'next-up');
    expect(line.indexOf('data-testid="up-next-words"')).toBeGreaterThan(
      line.indexOf('data-testid="next-up"'),
    );
    expect(here('../keys/NextBack.tsx')).not.toMatch(/LiveZoomControls|\btools\b/u);
    expect(here('../layout/columns/ArrangementLive.tsx')).not.toContain('LiveZoomControls');
  });

  it('Simple Mode (no Oops): NextBack draws no line of its own for them', () => {
    const html = markup(false);
    expect(html).not.toContain('show-oops');
    expect(html).not.toContain('data-testid="up-next"');
  });

  it('they never open the time bars’ kept room: Simple Mode has nothing under its bars, Pro Mode the cued video', () => {
    expect(here('../../simple/SimpleApp.tsx')).toMatch(/<PlayingBars[^>]*\bunder=\{null\}/u);
    expect(here('../layout/columns/ArrangementLiveTools.tsx')).toMatch(/under=\{\s*<VideoCueStrip \/>\s*\}/u);
  });

  it("each is 24 px, the line's own height: the line never grows; the level only where it fits", () => {
    const source = here('LiveZoom.tsx');
    const zoom = source.slice(source.indexOf('export function LiveZoomControls'));
    expect(zoom.match(/<IconButton\b[^>]*?size="xs"/gu)?.length).toBe(4);
    expect(zoom).not.toMatch(/size="sm"/u);
    expect(zoom).toMatch(/data-testid="live-zoom-level"/u);
    // A 20rem line has room for the level beside LIVE, Black-out, the ? and Keep this zoom.
    expect(zoom).toMatch(/@max-\[20rem\]\/live-line:hidden/u);
    expect(here('LivePreview.tsx')).toMatch(
      /className="@container\/live-line [^"]*\bflex h-6 items-center\b/u,
    );
    const icon = renderToStaticMarkup(
      createElement(IconButton, { icon: ZoomIn, label: 'Zoom in', size: 'xs' }),
    );
    expect(icon).toMatch(/class="[^"]*\bh-6 w-6\b/u);
  });
});
