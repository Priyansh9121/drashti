import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../../../../shared/engine/state';
import { useEngine } from '../../../engine/engine-store';
import type * as EngineStoreModule from '../../../engine/engine-store';
import { LiveLines } from '../../live/LivePreview';

// Zustand SSR reads its construction snapshot; use the actual store's current test fixture explicitly.
vi.mock('../../../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStoreModule>();
  return {
    ...actual,
    useEngine: Object.assign(
      (select: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        select(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});

const before = useEngine.getState();

afterEach(() => {
  useEngine.setState(before);
});

describe('arranged warning and detail locations', () => {
  it('keeps a running slide countdown below transport instead of in the fixed warning location', () => {
    const state = initialEngineState();
    state.autoAdvance = { startedAt: 0, durationMs: 30000 };
    useEngine.setState({ state });
    const props = { part: 'warnings' as const };
    const html = renderToStaticMarkup(
      createElement<NonNullable<Parameters<typeof LiveLines>[0]>>(LiveLines, props),
    );
    expect(html).not.toContain('data-testid="auto-advance"');
  });
});
