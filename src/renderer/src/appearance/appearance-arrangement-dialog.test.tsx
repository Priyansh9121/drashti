import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AppearanceView } from '../../../shared/appearance/appearances';
import { BLACK, WHITE } from '../../../shared/appearance/appearances';
import { deriveAppearance } from '../../../shared/appearance/derive';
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
  it('mounts all twenty approved choices while preserving Main selection, density, Motion and Moving', () => {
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
      'companion-desk',
      'reading-desk',
      'media-workbench',
      'laptop-deck',
      'lyrics-desk',
      'video-watch',
      'stage-cues',
      'room-to-read',
      'cross-desk',
      'inner-spine',
      'broadcast-bridge',
      'paired-bays',
    ]);
    expect(
      choices.filter((match) => match[0].includes('aria-checked="true"')).map((match) => match[1]),
    ).toEqual(['night']);
    expect([...markup.matchAll(/data-testid="layout-choice-[a-z]+"/gu)]).toHaveLength(3);
    expect(markup).toMatch(/<button\b[^>]*aria-checked="true"[^>]*data-testid="layout-choice-rekha"/u);
    expect([...markup.matchAll(/data-testid="appearance-motion-choice"/gu)]).toHaveLength(3);
    expect(markup).toContain('data-testid="appearance-moving"');
  });

  it.each(['Morning Sabha prayer and evening reading', 'પ્રભાત પ્રાર્થના અને સાંજની સભા'])(
    'keeps the full truncated custom name available on hover: %s',
    (name) => {
      const own = { id: 'own-a1b2c3d4e5f6', name, base: 'dark' as const, accent: '#5aa2ff' };
      const appearance = deriveAppearance(own);
      state.view = {
        choice: own.id,
        shown: own.id,
        list: [BLACK, WHITE, appearance],
        own: [own],
        motion: 'off',
        layout: 'saral',
        arrangement: 'console',
        moving: false,
        favourites: [],
      };
      const markup = renderToStaticMarkup(createElement(AppearanceDialog));
      const spans = [
        ...markup.matchAll(/<span\b([^>]*class="[^"]*\btruncate\b[^"]*"[^>]*)>([^<]*)<\/span>/gu),
      ].filter((match) => match[2] === name);
      expect(spans).toHaveLength(2);
      for (const span of spans) expect(span[1]).toContain(`title="${name}"`);
    },
  );
});
