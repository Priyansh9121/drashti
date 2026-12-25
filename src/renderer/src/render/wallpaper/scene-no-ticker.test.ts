import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import { Scene } from '../Scene';

/*
 * The ticker taken out (after alpha.25): a state an alpha.25 Main still sends with its ticker up (a node following
 * it), or a Look's group that still names it, draws no band, and a standard message sits on the bottom edge where it
 * once sat above the band. Rendered here without a page: only what each draws is read.
 */

function fromAlpha25(): EngineState {
  const state = initialEngineState();
  const ticker = {
    items: [{ id: 'a1', text: 'Placeholder announcement' }],
    startedAt: 1,
    shownAt: 1,
  } as unknown as null;
  return {
    ...state,
    layers: { ...state.layers, messages: [{ id: 'm1', text: 'Placeholder message' }], ticker },
  };
}

const drawn = (look = DEFAULT_LIVE_GROUP_LOOK) =>
  renderToStaticMarkup(
    createElement(Scene, {
      state: fromAlpha25(),
      canvas: { width: 1920, height: 1080 },
      scaling: 'fit',
      look,
    }),
  );

describe('a scene with an alpha.25 Main’s ticker up', () => {
  it('draws no ticker, and the message along the bottom edge', () => {
    const html = drawn();
    expect(html).not.toContain('data-testid="ticker"');
    expect(html).not.toContain('Placeholder announcement');
    expect(html).toContain('Placeholder message');
    expect(html).toMatch(/data-layer="messages" style="[^"]*bottom:0(?:px)?[;"]/u);
  });

  it('draws none for a group whose layers still name it', () => {
    const named = { ...DEFAULT_LIVE_GROUP_LOOK, layers: ['slide', 'messages', 'ticker'] as unknown as [] };
    const html = drawn(named);
    expect(html).not.toContain('data-testid="ticker"');
    expect(html).toContain('Placeholder message');
  });
});
