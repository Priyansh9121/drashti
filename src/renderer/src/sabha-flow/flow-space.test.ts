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
  const library = await import('../library/list/library-store');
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

  it('the Library and Sabha flow buttons: both at the top while both spaces are shut, both gone while either is open', async () => {
    computer();
    // The buttons' tooltips bring ui/movement/motion.ts, which waits for the page to load: it never does here.
    vi.stubGlobal('document', { readyState: 'loading' });
    const { SpaceButtons, spaceButtonsShown } = await import('../operator/layout/LibrarySheet');
    // Both shut (a static render reads the stores as they start): Pro Mode's two buttons, Simple Mode's one.
    const pro = { library: true, flow: true };
    const simple = { library: false, flow: true };
    const html = renderToStaticMarkup(createElement(SpaceButtons, pro));
    expect(html).toContain('data-testid="library-button"');
    expect(html).toContain('data-testid="sabha-flow-button"');
    const simpleHtml = renderToStaticMarkup(createElement(SpaceButtons, simple));
    expect(simpleHtml).toContain('data-testid="sabha-flow-button"');
    expect(simpleHtml).not.toContain('library-button');
    // The rule: gone while either space is open (the lead's 22:28 ruling), back as it closes.
    expect(spaceButtonsShown(pro, { library: false, flow: false })).toBe(true);
    expect(spaceButtonsShown(pro, { library: false, flow: true })).toBe(false);
    expect(spaceButtonsShown(pro, { library: true, flow: false })).toBe(false);
    // Simple Mode has no library: its Sabha flow button is gone only while its own space is open.
    expect(spaceButtonsShown(simple, { library: true, flow: false })).toBe(true);
    expect(spaceButtonsShown(simple, { library: false, flow: true })).toBe(false);
    // No buttons at all where neither is had (Simple Mode without Sabha flow chosen).
    expect(spaceButtonsShown({ library: false, flow: false }, { library: false, flow: false })).toBe(false);
  });
});
