import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LiveMonitor } from './ArrangementLive';
import { ArrangementTransport } from '../ArrangementTransport';
import { NextBack } from '../../keys/NextBack';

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
  it('is the named Live complementary landmark: its picture, the transport, then what is live and its rows', () => {
    const html = renderToStaticMarkup(
      createElement(LiveMonitor, {
        platform: 'darwin',
        run: () => undefined,
        accessory: mark('accessory'),
        details: mark('details'),
      }),
    );
    expect(html).toMatch(/^<aside\b/u);
    expect(html).toContain('aria-label="Live"');
    expect(html).toContain('data-testid="arrangement-live"');
    expect(html.indexOf('data-testid="live-preview"')).toBeLessThan(
      html.indexOf('data-testid="live-transport"'),
    );
    expect(html.indexOf('data-testid="live-transport"')).toBeLessThan(
      html.indexOf('data-testid="arrangement-live-details"'),
    );
    order(html.slice(html.indexOf('data-testid="arrangement-live-details"')), ['accessory', 'details']);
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
  it('has Up next, then Back · Next · Oops, outside the tool scroller and with nothing under them', () => {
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
    expect(html).not.toMatch(/overflow-(?:auto|scroll|hidden)|tool-drawer-scroll/u);
    order(html, ['up-next', 'back', 'next', 'oops']);
    expect(html.endsWith(`${part('oops')}>oops</div></div></div>`)).toBe(true);
  });

  it('opts NextBack into the new order without changing its legacy arrangement', () => {
    const props = {
      platform: 'darwin',
      run: () => undefined,
      arranged: true,
    };
    const arranged = renderToStaticMarkup(createElement(NextBack, props));
    const legacy = renderToStaticMarkup(
      createElement(NextBack, { platform: 'darwin', run: () => undefined }),
    );
    expect(arranged).toContain('data-testid="show-oops"');
    expect(arranged.indexOf('data-testid="up-next"')).toBeLessThan(
      arranged.indexOf('data-testid="show-back"'),
    );
    expect(legacy).not.toContain('data-testid="show-oops"');
    expect(legacy.indexOf('data-testid="show-back"')).toBeLessThan(legacy.indexOf('data-testid="up-next"'));
  });
});
