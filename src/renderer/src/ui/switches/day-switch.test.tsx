import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppearanceView } from '../../../../shared/appearance/colours/appearances';
import { useAppearance } from '../../appearance/appearance-store';
import { DayChoice, DaySwitch, HeaderDaySwitch } from './DaySwitch';

/* The sun switch as the keyboard and a screen reader have it. zustand's store is read as the server reads it. */
vi.mock('zustand', async (original) => {
  const real = await original<{ create: (make: unknown) => { getState: () => unknown } }>();
  return {
    ...real,
    create: (make: unknown) => {
      const store = real.create(make);
      return Object.assign((select: (state: unknown) => unknown) => select(store.getState()), store);
    },
  };
});

const view = (shown: string) =>
  ({
    choice: shown,
    shown,
    list: [
      { id: 's92', name: 'White Onyx and Black Amber', base: 'light' },
      { id: 's10', name: 'Placeholder colour', base: 'dark' },
    ],
  }) as unknown as AppearanceView;
const radios = (html: string) =>
  [...html.matchAll(/<button[^>]*role="radio"[^>]*>/gu)].map(([tag]) => ({
    name: /aria-label="([^"]*)"/u.exec(tag)?.[1],
    checked: tag.includes('aria-checked="true"'),
    tab: /tabindex="(-?\d)"/u.exec(tag)?.[1],
  }));

afterEach(() => {
  useAppearance.setState({ view: null, going: null });
});

describe('the sun switch', () => {
  it('is one group of four named choices, the one shown its one Tab stop', () => {
    useAppearance.setState({ view: view('s92') });
    const html = renderToStaticMarkup(<DaySwitch size="small" />);
    expect(html).toContain('role="radiogroup" aria-label="Time of day"');
    expect(radios(html)).toEqual([
      { name: 'Sunrise', checked: false, tab: '-1' },
      { name: 'Day', checked: false, tab: '-1' },
      { name: 'Dusk', checked: true, tab: '0' },
      { name: 'Night', checked: false, tab: '-1' },
    ]);
  });

  it('is at the stop it goes to from the press on, and at none with another colour', () => {
    useAppearance.setState({ view: view('s92'), going: 's83' });
    expect(radios(renderToStaticMarkup(<DaySwitch size="large" />)).map((radio) => radio.checked)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    useAppearance.setState({ view: view('s10'), going: null });
    const none = radios(renderToStaticMarkup(<DaySwitch size="large" />));
    expect(none.some((radio) => radio.checked)).toBe(false);
    expect(none.map((radio) => radio.tab)).toEqual(['0', '-1', '-1', '-1']);
    expect(renderToStaticMarkup(<DayChoice />)).toContain('Placeholder colour is chosen now.');
  });

  it('is one round key in the top bar, named by its stop, until it is pressed', () => {
    useAppearance.setState({ view: view('s92') });
    const html = renderToStaticMarkup(<HeaderDaySwitch />);
    expect(html).toContain('aria-label="Time of day: Dusk"');
    expect(html).toContain('aria-expanded="false"');
    expect(radios(html)).toEqual([]);
  });

  it('draws the key of the top bar as only what is seen of it, and its pill, which opens under a hand, whole', () => {
    const parts = () => {
      const html = renderToStaticMarkup(<DaySwitch size="small" />);
      return [...html.matchAll(/data-day-part="((?:glass|face|far)\d)"/gu)].map(([, part]) => part);
    };
    useAppearance.setState({ view: view('s92') });
    // To go to any of the four at once.
    expect(parts()).toHaveLength(12);
    // Dusk's glass, its half light and the ring round it.
    expect(renderToStaticMarkup(<HeaderDaySwitch />).match(/<image/gu)).toHaveLength(3);
    // No stop is lit in another colour, and the knob waits as a bead: in the bar with no glass, whose colours are its own.
    useAppearance.setState({ view: view('s10') });
    const pill = renderToStaticMarkup(<DaySwitch size="small" />);
    const key = renderToStaticMarkup(<HeaderDaySwitch />);
    for (const html of [pill, key]) expect(html).toContain('data-day-part="plain"');
    expect(key).not.toContain('<image');
    expect(pill).toContain('data-day-part="bead"');
    // The round key then has the four times of day in little: never an empty place.
    expect(/<svg data-day-sign.*?<\/svg>/u.exec(key)?.[0].match(/<(?:path|circle)/gu)).toHaveLength(4);
    // The large one is drawn once its window stands: it adds next to nothing to the opening of it.
    expect(renderToStaticMarkup(<DaySwitch size="large" />)).not.toContain('<svg');
  });
});
