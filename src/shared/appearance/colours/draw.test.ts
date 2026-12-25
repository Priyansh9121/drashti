import { describe, expect, it } from 'vitest';
import type { AppearanceNow } from './appearances';
import { drawAppearance, type AppearanceRoot } from './draw';

/*
 * What <html> is told (Sessions 39–40, 60; alpha.24): the appearance's custom properties and the attributes the styles
 * follow, among them the window's look (QA24-UI-4): data-window-look is "depth" while the window follows the computer
 * (styles/look-depth.css draws B · Depth then), "flat" in an appearance chosen by name.
 */

function aRoot(): AppearanceRoot & { props: Record<string, string> } {
  const props: Record<string, string> = {};
  return {
    props,
    style: {
      setProperty: (name: string, value: string) => {
        props[name] = value;
      },
    },
    dataset: {},
  };
}

const now = (depth: boolean): AppearanceNow => ({
  id: 'black',
  base: 'dark',
  vars: { '--color-ink': '#09090b' },
  motion: 'calm',
  moving: true,
  look: [],
  slow: false,
  chip: 'yes',
  depth,
  layout: 'saral',
});

describe('drawAppearance', () => {
  it('sets the persisted arrangement before paint independently of the density Layout', () => {
    const root = aRoot();
    drawAppearance(root, { ...now(true), layout: 'rekha', arrangement: 'night' });
    expect(root.dataset['arrangement']).toBe('night');
    expect(root.dataset['layout']).toBe('rekha');
    drawAppearance(root, now(false));
    expect(root.dataset['arrangement']).toBe('console');
  });
  it('says how the switches are drawn (alpha.31): the one given, and Plain for none or one there is not', () => {
    const root = aRoot();
    drawAppearance(root, now(false));
    expect(root.dataset['switches']).toBe('plain');
    drawAppearance(root, { ...now(false), switches: 'daybreak' });
    expect(root.dataset['switches']).toBe('daybreak');
    drawAppearance(root, { ...now(false), switches: 'lava' as never });
    expect(root.dataset['switches']).toBe('plain');
  });
  it('passes native visibility to the motion hold independently of the page visibility API', () => {
    const root = aRoot();
    drawAppearance(root, { ...now(false), windowVisible: false });
    expect(root.dataset['windowVisible']).toBe('no');
    drawAppearance(root, { ...now(false), windowVisible: true });
    expect(root.dataset['windowVisible']).toBe('yes');
  });

  it('sets the custom properties and says the window’s look: depth while following the computer, flat otherwise', () => {
    const root = aRoot();
    drawAppearance(root, now(true));
    expect(root.props['--color-ink']).toBe('#09090b');
    expect(root.dataset).toMatchObject({ appearance: 'black', base: 'dark', windowLook: 'depth' });
    drawAppearance(root, now(false));
    expect(root.dataset['windowLook']).toBe('flat');
  });

  it('says what the colour is made of: glass where it names it, and metal again after it', () => {
    const root = aRoot();
    drawAppearance(root, { ...now(true), vars: { '--console-mat': 'glass' } });
    expect(root.dataset['material']).toBe('glass');
    drawAppearance(root, { ...now(true), vars: { '--console-mat': 'initial' } });
    expect(root.dataset['material']).toBe('metal');
    drawAppearance(root, now(true));
    expect(root.dataset['material']).toBe('metal');
  });

  it('says whether the keys are of the window’s own tone, by the words on them', () => {
    const root = aRoot();
    drawAppearance(root, { ...now(true), vars: { '--console-tx': '#111111', '--console-kt': '#fefefe' } });
    expect(root.dataset['keyTone']).toBe('own');
    drawAppearance(root, { ...now(true), vars: { '--console-tx': '#111111', '--console-kt': '#111111' } });
    expect(root.dataset['keyTone']).toBe('window');
    drawAppearance(root, now(true));
    expect(root.dataset['keyTone']).toBe('window');
  });

  it('says the Layout (alpha.28 UI pass): data-layout, which every Layout rule keys on, changed in place', () => {
    const root = aRoot();
    drawAppearance(root, now(true));
    expect(root.dataset['layout']).toBe('saral');
    drawAppearance(root, { ...now(true), layout: 'ek' });
    expect(root.dataset['layout']).toBe('ek');
    drawAppearance(root, { ...now(true), layout: 'rekha' });
    expect(root.dataset['layout']).toBe('rekha');
  });
});
