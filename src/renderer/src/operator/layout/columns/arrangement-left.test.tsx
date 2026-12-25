import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const key = 'drashti.ui.panel.sabha-flow.open';

function computer(flowOpen: boolean) {
  const items = new Map([[key, JSON.stringify(flowOpen)]]);
  const storage = {
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => {
      items.set(name, value);
    },
  };
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }),
  );
  vi.stubGlobal('document', { readyState: 'loading' });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('the arranged Library and Sabha flow head', () => {
  it('keeps both complete button names in the same head when shut', async () => {
    computer(false);
    const { SpaceButtons } = await import('../LibrarySheet');
    const html = renderToStaticMarkup(
      createElement(SpaceButtons, { library: true, flow: true, arrangement: true }),
    );
    expect(html).toContain('data-list-column-head=""');
    expect(html).toContain('data-testid="library-button"');
    expect(html).toContain('data-testid="sabha-flow-button"');
    expect(html).toContain('Library');
    expect(html).toContain('Sabha flow');
    expect(html).toContain('data-testid="today-calendar-room"');
    expect(html).not.toContain('truncate');
  });

  it('preserves flowspace27: both head buttons are gone while the remembered flow is open', async () => {
    computer(true);
    const { SpaceButtons } = await import('../LibrarySheet');
    const html = renderToStaticMarkup(
      createElement(SpaceButtons, { library: true, flow: true, arrangement: true }),
    );
    expect(html).toBe('');
  });

  it('retains the existing default behavior for Simple Mode and unarranged callers', async () => {
    computer(true);
    const { SpaceButtons } = await import('../LibrarySheet');
    expect(renderToStaticMarkup(createElement(SpaceButtons, { library: false, flow: true }))).toBe('');
    expect(renderToStaticMarkup(createElement(SpaceButtons, { library: true, flow: true }))).toBe('');
  });

  it('does not invent any tool button when neither Library nor flow is available', async () => {
    computer(false);
    const { SpaceButtons } = await import('../LibrarySheet');
    expect(
      renderToStaticMarkup(createElement(SpaceButtons, { library: false, flow: false, arrangement: true })),
    ).toBe('');
  });
});
