import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';

/*
 * Nothing starts to move within 0.8 s of a change of the show (engine/show-quiet.ts). The corner's own cards did not ask,
 * and opened out of their pills beside LIVE: now it is asked where every notice asks how it arrives (ui/movement/motion.ts).
 */
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A window that has opened, with the real arrivals; what is told it of the show is these modules' own. */
async function openedWindow() {
  const heard = new Map<string, () => void>();
  vi.stubGlobal('window', {
    addEventListener: (name: string, does: () => void) => void heard.set(name, does),
  });
  vi.stubGlobal('document', {
    readyState: 'loading',
    documentElement: { dataset: {} },
    body: { classList: { contains: () => true }, matches: () => false },
  });
  vi.resetModules();
  const { noteShowChange } = await import('../../engine/show-changed');
  const { useArrival } = await import('./motion');
  const { Notice } = await import('../dialogs/Notice');
  heard.get('pointerdown')?.();
  const Comes = ({ as }: { as: string }) => createElement('i', { 'data-motion': useArrival(as) });
  return {
    noteShowChange,
    comes: (as: string) => renderToStaticMarkup(createElement(Comes, { as })),
    said: () => renderToStaticMarkup(createElement(Notice, { title: 'Placeholder operator notice' })),
  };
}

it('a notice that comes within 0.8 s of a change of the show is simply there, whoever says it', async () => {
  const { noteShowChange, comes, said } = await openedWindow();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000);
  noteShowChange();
  clock.mockReturnValue(10_800);
  expect(said()).not.toContain('data-motion=');
  expect(comes('notice')).not.toContain('data-motion=');
  // A dialog asks for itself what of it may move then (ui/dialogs/Dialog.tsx).
  expect(comes('dialog')).toContain('data-motion="dialog"');
  clock.mockReturnValue(10_801);
  expect(said()).toContain('data-motion="notice"');
  expect(comes('notice')).toContain('data-motion="notice"');
});
