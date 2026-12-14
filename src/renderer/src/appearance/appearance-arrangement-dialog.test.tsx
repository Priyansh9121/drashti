import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AppearanceView } from '../../../shared/appearance/appearances';
import { BLACK, WHITE } from '../../../shared/appearance/appearances';
import { AppearanceDialog } from './AppearanceDialog';
import type * as AppearanceStoreModule from './appearance-store';
import type * as DialogModule from '../ui/Dialog';

const state = vi.hoisted(() => ({ view: null as AppearanceView | null, onChoose: vi.fn() }));
vi.mock('./appearance-store', async (original) => ({
  ...(await original<typeof AppearanceStoreModule>()),
  useAppearance: (
    select: (value: { open: boolean; view: AppearanceView | null; problem: null }) => unknown,
  ) => select({ open: true, view: state.view, problem: null }),
  useArrangementSelection: () => ({
    arrangement: state.view?.arrangement ?? 'console',
    chooseArrangement: state.onChoose,
  }),
}));
vi.mock('../ui/Dialog', async (original) => ({
  ...(await original<typeof DialogModule>()),
  Dialog: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));

describe('Appearance dialog arrangement integration', () => {
  it('mounts all eight arrangement choices from the Main view while preserving density, Motion and Moving', () => {
    state.view = {
      choice: 'follow',
      shown: 'white',
      list: [BLACK, WHITE],
      own: [],
      motion: 'off',
      layout: 'rekha',
      arrangement: 'night',
      moving: false,
      favourites: [],
    };
    const markup = renderToStaticMarkup(createElement(AppearanceDialog));
    const choices = [...markup.matchAll(/<button\b[^>]*data-testid="arrangement-choice-([a-z-]+)"[^>]*>/gu)];
    expect(choices.map((match) => match[1])).toEqual([
      'console',
      'night',
      'daylight',
      'mirror',
      'slides-first',
      'studio',
      'big-live',
      'cue-list',
    ]);
    expect(
      choices.filter((match) => match[0].includes('aria-checked="true"')).map((match) => match[1]),
    ).toEqual(['night']);
    expect([...markup.matchAll(/data-testid="layout-choice-[a-z]+"/gu)]).toHaveLength(3);
    expect(markup).toMatch(/<button\b[^>]*aria-checked="true"[^>]*data-testid="layout-choice-rekha"/u);
    expect([...markup.matchAll(/data-testid="appearance-motion-choice"/gu)]).toHaveLength(3);
    expect(markup).toContain('data-testid="appearance-moving"');
  });
});
