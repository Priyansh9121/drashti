import { beforeEach, expect, it } from 'vitest';
import type { AppearanceView } from '../../../shared/appearance/colours/appearances';
import {
  chooseMotion,
  chooseSwitches,
  connectAppearance,
  starAppearance,
  useAppearance,
} from './appearance-store';

/*
 * The Appearance window's star and ticks, shown before Main has answered (alpha.33; library/undo/at-once.ts). Main is
 * stood in for by one view, changed as each question is answered.
 */

type Answered = { ok: true } | { ok: false; message: string };
let main: AppearanceView;
let waiting: ((refusal?: string) => void)[] = [];
const asked = (change: Partial<AppearanceView>) =>
  new Promise<Answered>((resolve) => {
    waiting.push((refusal) => {
      if (refusal === undefined) main = { ...main, ...change };
      resolve(refusal === undefined ? { ok: true } : { ok: false, message: refusal });
    });
  });
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const answer = async (refusal?: string) => {
  await settle();
  waiting.shift()?.(refusal);
  await settle();
};
const view = () => useAppearance.getState().view;

beforeEach(async () => {
  main = {
    choice: 'black',
    shown: 'black',
    list: [],
    own: [],
    motion: 'lively',
    layout: 'dock',
    moving: true,
    favourites: ['white'],
  } as unknown as AppearanceView;
  waiting = [];
  (globalThis as { window?: unknown }).window = {
    drashti: {
      appearance: {
        view: () => Promise.resolve(main),
        onOpen: () => undefined,
        onChanged: () => undefined,
        setFavourite: (id: string, on: boolean) =>
          asked({ favourites: on ? [...main.favourites, id] : main.favourites.filter((f) => f !== id) }),
        setMotion: (motion: AppearanceView['motion']) => asked({ motion }),
        setSwitches: (switches: 'plain') => asked({ switches }),
      },
    },
  };
  connectAppearance();
  useAppearance.setState({ view: main, problem: null });
  await settle();
});

it('a star is there at once, and two straight after each other come out right though the first is refused', async () => {
  void starAppearance('black', true);
  void starAppearance('white', false);
  expect(view()?.favourites).toEqual(['black']);
  await answer('Placeholder reason');
  expect(view()?.favourites).toEqual([]);
  expect(useAppearance.getState().problem).toBe('Placeholder reason');
  await answer();
  expect(view()?.favourites).toEqual([]);
  expect(main.favourites).toEqual([]);
});

it('a tick is there at once; refused, it is where it was', async () => {
  void chooseMotion('calm');
  expect(view()?.motion).toBe('calm');
  await answer('Placeholder reason');
  expect(view()?.motion).toBe('lively');
  void chooseSwitches('plain');
  expect(view()?.switches).toBe('plain');
  await answer();
  expect(view()?.switches).toBe('plain');
  expect(useAppearance.getState().problem).toBeNull();
});
