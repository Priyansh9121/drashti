import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastRatio } from '../../../../shared/words/contrast';
import { lookOf31, pressStands31, type Pressed31 } from '../answers/press';
import { confirms31, PULSE31, ringColour31, ringMetal31 } from './pulse';

describe('the ring that says the work is done (the owner’s nine rules, 1)', () => {
  it('goes out for work that has ended well, in the app’s own words, and for nothing else', () => {
    for (const said of [
      'Added “Placeholder kirtan” to “Placeholder list”',
      'Saved “Placeholder layout”',
      'Undone: Removed “Placeholder kirtan”',
      'Made the slide “Placeholder”',
    ])
      expect(confirms31(said), said).toBe(true);
    for (const said of [
      'Removed “Placeholder”',
      'Moved “Placeholder” up',
      'Deleted 3 playlists',
      'Could not add',
    ])
      expect(confirms31(said), said).toBe(false);
  });

  it('is seen: 2 to 3 px thick, 12 to 16 px out, and over in under half a second', () => {
    expect(PULSE31.line).toBeGreaterThanOrEqual(2);
    expect(PULSE31.line).toBeLessThanOrEqual(3);
    expect(PULSE31.out).toBeGreaterThanOrEqual(12);
    expect(PULSE31.out).toBeLessThanOrEqual(16);
    expect(PULSE31.duration).toBeLessThan(500);
  });

  it('is in the metal of the colour’s own keys, and on white as deep in its shade as it takes to be seen', () => {
    const [dark, light] = [[16, 16, 18] as const, [244, 244, 246] as const];
    expect(ringMetal31('#f0c45c', '#7a5210', [dark])).toBe('#f0c45c');
    const shaded = ringMetal31('#f0c45c', '#7a5210', [light]) ?? '';
    expect(contrastRatio(shaded, '#f4f4f6')).toBeGreaterThanOrEqual(3);
    // No deeper than that: it is still gold, and not its dark side.
    expect(contrastRatio(shaded, '#f4f4f6')).toBeLessThan(3.2);
    // The two simple colours have none, and a metal nobody would see is no ring: the button's own colours then.
    expect(ringMetal31('', '', [dark])).toBeNull();
    expect(ringMetal31('#2a2a2e', '#1c1c1f', [dark])).toBeNull();
  });

  it('is the button’s own colour where there is no metal: its face where that stands out, else its edge, else its words', () => {
    const [dark, light] = [[20, 24, 40] as const, [246, 246, 250] as const];
    const gold = [232, 180, 60, 1] as const;
    const grey = [34, 38, 56, 1] as const;
    const white = [240, 240, 245, 1] as const;
    expect(ringColour31([gold, grey, white], [dark])).toBe('#e8b43c');
    expect(ringColour31([grey, [0, 0, 0, 0], white], [dark])).toBe('#f0f0f5');
    // Pale on a pale window: never a ring nobody sees where one of its colours is seen.
    const ring = ringColour31(
      [
        [250, 250, 252, 1],
        [190, 192, 200, 1],
        [30, 34, 60, 1],
      ],
      [light],
    );
    expect(contrastRatio(ring ?? '#fff', '#f6f6fa')).toBeGreaterThan(3);
    expect(ringColour31([[0, 0, 0, 0]], [dark])).toBeNull();
  });
});

describe('the colours of what was pressed', () => {
  afterEach(() => vi.unstubAllGlobals());
  const gold = {
    backgroundImage: 'linear-gradient(rgb(240, 200, 90), rgb(200, 150, 40))',
    backgroundSize: '250% 100%',
    backgroundPosition: '0px 0px',
    backgroundColor: 'rgb(214, 170, 60)',
    borderTopColor: 'rgb(150, 110, 20)',
  };
  const bare = {
    backgroundImage: 'none',
    backgroundSize: 'auto',
    backgroundPosition: '0% 0%',
    backgroundColor: 'rgba(0, 0, 0, 0)',
    borderTopColor: 'rgba(0, 0, 0, 0)',
  };
  const words = { color: 'rgb(30, 20, 0)', borderTopLeftRadius: '9px' };
  /** A button that says `is` of itself, with one piece of paint in it. */
  const look = (own: object, is: string[] = [], piece: string | null = null) => {
    const worn = { ...gold, color: 'rgb(1, 2, 3)', borderTopLeftRadius: '1px' };
    const button = {
      querySelector: (list: string) =>
        list.split(', ').some((one) => {
          const [, scope = '', part = ''] = /^:scope(\S*) > (\S+)$/u.exec(one) ?? [];
          return part === piece && (scope === '' || is.includes(scope));
        })
          ? 'worn'
          : null,
    };
    vi.stubGlobal('getComputedStyle', (of: unknown) => (of === 'worn' ? worn : { ...own, ...words }));
    return lookOf31(button as unknown as Element);
  };
  const golden = {
    face: gold.backgroundImage,
    fit: gold.backgroundSize,
    place: gold.backgroundPosition,
    ground: gold.backgroundColor,
    edge: gold.borderTopColor,
    words: words.color,
    round: 9,
  };

  it('are its own where it wears its face itself', () => {
    expect(look(gold)).toEqual(golden);
  });

  it('are read from the piece that wears its face, drawn aside or leaning with the pointer, or at work', () => {
    for (const piece of ['[data-console-magnetic-face30]', '[data-tilt-sheet31]', '[data-answer-face31]'])
      expect(look(bare, [], piece), piece).toEqual(golden);
    const work = '[data-console-work-face30]';
    expect(look(bare, ['[data-console-work-face-owner30]'], work)).toEqual(golden);
    // With no movement the button keeps its own ground, and the piece in it has none (ui/buttons/ConsoleButtonPaint.tsx).
    expect(look(gold, [], work)).toEqual(golden);
    expect(look(bare, [], work).ground).toBe(bare.backgroundColor);
  });
});

describe('where what was pressed stands once its work is done', () => {
  const control = (there: boolean, left: number) =>
    ({
      isConnected: there,
      checkVisibility: () => there,
      getBoundingClientRect: () => ({ left, top: 0, width: 80, height: 32 }),
    }) as unknown as HTMLElement;
  const press = (at: HTMLElement, over: Element | null, home: Pressed31 | null): Pressed31 =>
    ({ control: at, over, home, at: 0 }) as unknown as Pressed31;
  const closed = { isConnected: false } as Element;
  const open = { isConnected: true } as Element;

  it('is the button itself while it is there, and what opened its dialog once that has closed', () => {
    const opener = press(control(true, 5), null, null);
    expect(pressStands31(press(control(true, 40), open, opener))?.box.left).toBe(40);
    expect(pressStands31(press(control(false, 40), closed, opener))?.box.left).toBe(5);
  });

  it('is nowhere while a dialog is still over what opened it, and where nothing of it is left', () => {
    const opener = press(control(true, 5), null, null);
    expect(pressStands31(press(control(false, 40), open, opener))).toBeNull();
    expect(pressStands31(press(control(false, 40), null, null))).toBeNull();
  });
});
