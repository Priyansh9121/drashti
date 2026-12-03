import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * Sabha flow in a space of its own, like Library (alpha.27 flowspace27; the owner's O31: "make sabha flow in a space of
 * its own … like clicking library opens a new GUI"). One space at a time: opening Sabha flow shuts the library, and
 * every way into the library (its button, Cmd+F, a list asked for from elsewhere) shuts Sabha flow. Whether the space
 * was open is remembered on this computer under the key that held "unfolded" before, so nobody's setting is lost; a
 * space open at start was not opened by the operator, so it takes no keyboard then.
 */

const KEY = 'drashti.ui.panel.sabha-flow.open';

function computer(stored: Record<string, string> = {}) {
  const items = new Map(Object.entries(stored));
  const storage = {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      items.set(k, v);
    },
  };
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }),
  );
  return items;
}

async function stores() {
  const flow = await import('./flow-store');
  const library = await import('../library/library-store');
  return { flow, library };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('Sabha flow and the library: one space at a time (flowspace27)', () => {
  it('opening Sabha flow shuts the library, and is remembered on this computer', async () => {
    const items = computer();
    const { flow, library } = await stores();
    library.openLibrary();
    flow.setFlowPanelOpen(true);
    expect(library.useLibraryTab.getState().open).toBe(false);
    expect(flow.useFlowPanel.getState().open).toBe(true);
    expect(items.get(KEY)).toBe('true');
  });

  it('every way into the library shuts Sabha flow: its button and Cmd+F (openLibrary), a list asked for (setLibraryTab)', async () => {
    const items = computer();
    const { flow, library } = await stores();
    flow.setFlowPanelOpen(true);
    library.openLibrary();
    expect(flow.useFlowPanel.getState().open).toBe(false);
    expect(items.get(KEY)).toBe('false');
    library.closeLibrary();
    flow.setFlowPanelOpen(true);
    library.setLibraryTab('media');
    expect(flow.useFlowPanel.getState().open).toBe(false);
    expect(library.useLibraryTab.getState()).toMatchObject({ open: true, tab: 'media' });
  });

  it('shutting the library leaves Sabha flow as it was', async () => {
    computer();
    const { flow, library } = await stores();
    library.openLibrary();
    library.closeLibrary();
    expect(flow.useFlowPanel.getState().open).toBe(false);
  });

  it('a computer that had Sabha flow unfolded starts with its space open, taking no keyboard at start', async () => {
    computer({ [KEY]: 'true' });
    const { flow } = await stores();
    expect(flow.useFlowPanel.getState()).toMatchObject({ open: true, asked: false });
    flow.setFlowPanelOpen(false);
    flow.setFlowPanelOpen(true);
    // Opened by the operator: the space takes the keyboard as it opens.
    expect(flow.useFlowPanel.getState()).toMatchObject({ open: true, asked: true });
    // Opened by a PDF dropped on its button: the keyboard stays where it was.
    flow.setFlowPanelOpen(false);
    flow.setFlowPanelOpen(true, false);
    expect(flow.useFlowPanel.getState()).toMatchObject({ open: true, asked: false });
  });

  it('the Library and Sabha flow buttons are both gone while either space is open, and back as it closes', async () => {
    computer();
    // The buttons' tooltips bring ui/motion.ts, which waits for the page to load: it never does here.
    vi.stubGlobal('document', { readyState: 'loading' });
    const { flow, library } = await stores();
    const { SpaceButtons } = await import('../operator/LibrarySheet');
    const buttons = (props: { library: boolean; flow: boolean }) =>
      renderToStaticMarkup(createElement(SpaceButtons, props));
    const both = { library: true, flow: true };
    expect(buttons(both)).toContain('data-testid="library-button"');
    expect(buttons(both)).toContain('data-testid="sabha-flow-button"');
    flow.setFlowPanelOpen(true);
    expect(buttons(both)).toBe('');
    flow.setFlowPanelOpen(false);
    library.openLibrary();
    expect(buttons(both)).toBe('');
    library.closeLibrary();
    expect(buttons(both)).toContain('data-testid="sabha-flow-button"');
    // Simple Mode has no library: its Sabha flow button alone, gone only while its own space is open.
    library.openLibrary();
    expect(buttons({ library: false, flow: true })).toContain('data-testid="sabha-flow-button"');
    expect(buttons({ library: false, flow: true })).not.toContain('library-button');
  });
});
