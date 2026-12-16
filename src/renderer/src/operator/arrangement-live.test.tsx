import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArrangementLive, LiveMonitor, type LivePresentation } from './ArrangementLive';
import { ArrangementTransport } from './ArrangementTransport';
import { NextBack } from './NextBack';

const mark = (id: string) => createElement('div', { 'data-part': id }, id);
const part = (id: string) => `data-part="${id}"`;
const order = (html: string, ids: readonly string[]) => {
  for (const id of ids) expect(html, `${id} remains present`).toContain(part(id));
  for (let index = 1; index < ids.length; index++)
    expect(html.indexOf(part(ids[index - 1] ?? '')), ids.join(' → ')).toBeLessThan(
      html.indexOf(part(ids[index] ?? '')),
    );
};

describe('arrangement LIVE composition', () => {
  it('retains the named Live complementary landmark', () => {
    const html = renderToStaticMarkup(
      createElement(ArrangementLive, { program: mark('program'), controls: mark('transport') }),
    );
    expect(html).toMatch(/^<aside\b/u);
    expect(html).toContain('aria-label="Live"');
  });
  it.each(['column', 'compact', 'studio', 'big'] as const)(
    '%s keeps program, transport and live details in that order',
    (presentation: LivePresentation) => {
      const html = renderToStaticMarkup(
        createElement(ArrangementLive, {
          presentation,
          program: mark('program'),
          preview: mark('preview'),
          controls: mark('transport'),
          details: mark('details'),
        }),
      );
      expect(html).toContain('data-testid="arrangement-live"');
      expect(html).toContain(`data-live-presentation="${presentation}"`);
      order(html, ['program', 'transport', 'details']);
      expect(html.match(/data-part="program"/gu)).toHaveLength(1);
      expect(html).not.toMatch(/data-part="(tool|desk|clear|wallpaper)"/u);
      if (presentation === 'studio') order(html, ['preview', 'program']);
      else expect(html).not.toContain(part('preview'));
    },
  );

  it('does not create an empty detail pane or an empty preview outside Studio', () => {
    const html = renderToStaticMarkup(
      createElement(ArrangementLive, { program: mark('program'), controls: mark('transport') }),
    );
    expect(html).not.toContain('data-testid="arrangement-live-details"');
    expect(html).not.toContain('data-testid="arrangement-next-preview"');
    order(html, ['program', 'transport']);
  });

  it('connects the real program and transport once, with Oops under the program', () => {
    const html = renderToStaticMarkup(
      createElement(LiveMonitor, { platform: 'darwin', run: () => undefined }),
    );
    for (const id of ['live-preview', 'up-next', 'show-back', 'show-next', 'show-oops'])
      expect(html.match(new RegExp(`data-testid="${id}"`, 'gu')), id).toHaveLength(1);
    expect(html.indexOf('data-testid="live-preview"')).toBeLessThan(html.indexOf('data-testid="show-oops"'));
    expect(html).not.toContain('data-testid="layer-bar"');
    expect(html).not.toContain('data-testid="tool-dock"');
  });
});

describe('arrangement transport', () => {
  it('keeps every warning between Up next and Back · Next · Oops, outside the tool scroller', () => {
    const html = renderToStaticMarkup(
      createElement(ArrangementTransport, {
        upNext: mark('up-next'),
        warnings: createElement('div', {}, mark('missing-file'), mark('missing-sound')),
        back: mark('back'),
        next: mark('next'),
        oops: mark('oops'),
      }),
    );
    order(html, ['up-next', 'missing-file', 'missing-sound', 'back', 'next', 'oops']);
    expect(html).toContain('data-testid="live-warnings"');
    expect(html).toContain('data-testid="live-transport"');
    expect(html).not.toMatch(/overflow-(?:auto|scroll|hidden)|tool-drawer-scroll/u);
  });

  it('keeps the warning location empty without adding warning text when no warning exists', () => {
    const html = renderToStaticMarkup(
      createElement(ArrangementTransport, {
        upNext: mark('up-next'),
        back: mark('back'),
        next: mark('next'),
        oops: mark('oops'),
      }),
    );
    expect(html).toContain('data-testid="live-transport"');
    expect(html).not.toContain('undefined');
    order(html, ['up-next', 'back', 'next', 'oops']);
  });

  it('opts NextBack into the new order without changing its legacy arrangement', () => {
    const props = {
      platform: 'darwin',
      run: () => undefined,
      arranged: true,
      warnings: mark('warning'),
    };
    const arranged = renderToStaticMarkup(createElement(NextBack, props));
    const legacy = renderToStaticMarkup(
      createElement(NextBack, { platform: 'darwin', run: () => undefined }),
    );
    expect(arranged).toContain(part('warning'));
    expect(arranged).toContain('data-testid="show-oops"');
    expect(arranged.indexOf('data-testid="up-next"')).toBeLessThan(arranged.indexOf(part('warning')));
    expect(arranged.indexOf(part('warning'))).toBeLessThan(arranged.indexOf('data-testid="show-back"'));
    expect(legacy).not.toContain('data-testid="show-oops"');
    expect(legacy.indexOf('data-testid="show-back"')).toBeLessThan(legacy.indexOf('data-testid="up-next"'));
  });
});
