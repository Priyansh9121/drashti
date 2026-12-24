import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BIG_MOMENTS_30 } from '../../../shared/big-moments30';
import { TRANSITION_KINDS, TRANSITION_NAMES } from '../../../shared/transition-registry';
import { drawnSlideTransition, resolveTransitionKind } from '../render/catalogue-motion';
import type * as DialogModule from '../ui/Dialog';
import { transitionNote31, TransitionSelect31 } from '../ui/TransitionOptions30';
import { TRANSITION_GROUPS31, TransitionGallery31 } from './TransitionGallery31';

// A dialog is drawn into the page's body, and there is no page here.
vi.mock('../ui/Dialog', async (original) => ({
  ...(await original<typeof DialogModule>()),
  Dialog: ({ children }: { children: ReactNode }) => children,
}));

const plain = [
  ['none', 'The presentation’s'],
  ['cut', 'Cut (at once)'],
] as const;
const nothing = () => undefined;
const draw = (value: string) =>
  renderToStaticMarkup(
    <TransitionGallery31
      label="Comes on with"
      value={value}
      plain={plain}
      onChoose={nothing}
      onClose={nothing}
    />,
  );
const tiles = (html: string) => html.match(/<button[^>]*role="option"[^>]*>/gu) ?? [];

describe('the gallery of slide changes (alpha.31)', () => {
  it('has every change once, the Big moments first', () => {
    expect(TRANSITION_GROUPS31[0]?.name).toBe('Big moments');
    expect(TRANSITION_GROUPS31[0]?.kinds).toEqual(BIG_MOMENTS_30.map((item) => item.kind));
    const kinds = TRANSITION_GROUPS31.flatMap((group) => group.kinds);
    expect([...kinds].sort()).toEqual(TRANSITION_KINDS.filter((kind) => kind !== 'cut').sort());
    expect(TRANSITION_GROUPS31.every((group) => group.kinds.length > 0)).toBe(true);
  });

  it('is one list for the keyboard and a screen reader, the chosen one said and holding its Tab stop', () => {
    const all = tiles(draw('whirlwind'));
    expect(all).toHaveLength(TRANSITION_KINDS.length + 1);
    expect(all.slice(0, 3).map((tile) => /data-kind="([^"]+)"/u.exec(tile)?.[1])).toEqual([
      'none',
      'cut',
      'gold-dust',
    ]);
    for (const mark of ['aria-selected="true"', 'tabindex="0"', 'data-autofocus']) {
      const marked = all.filter((tile) => tile.includes(mark));
      expect(marked, mark).toHaveLength(1);
      expect(marked[0]).toContain('data-kind="whirlwind"');
    }
    expect(all.every((tile) => / aria-label="[^"]+"/u.test(tile))).toBe(true);
    expect(draw('whirlwind')).toMatch(/role="listbox"[^>]*aria-label="Comes on with"/u);
  });

  it('opens with every sample still to be drawn, and none of them moving', () => {
    const html = draw('none');
    expect(html.match(/data-sample=/gu)).toHaveLength(TRANSITION_KINDS.length - 1);
    expect(html).not.toMatch(/<canvas|data-part=/u);
  });

  it('keeps today’s notes, at the tile and under the gallery', () => {
    const whirlwind =
      'The boldest change: the slide breaks into pieces. Not for a slide with a murti or a saint’s photo. Reduced motion and screens that cannot draw them smoothly use Fade.';
    expect(transitionNote31('whirlwind')).toBe(whirlwind);
    expect(transitionNote31('universes')).toBe(
      'The longest change: the slide flies off into space, and the next comes from afar past other worlds. Not for a slide with a murti or a saint’s photo. Reduced motion and screens that cannot draw them smoothly use Fade.',
    );
    expect(transitionNote31('gold-dust')).toMatch(/^Big moments are calm changes\./u);
    expect(transitionNote31('wipe')).toBe(
      'It moves the words; pictures always fade. With reduced motion, or on a slow computer, it is a Fade.',
    );
    for (const kind of ['gl-page', 'barn-doors-v', 'zoom-through'])
      expect(transitionNote31(kind), kind).toBe(
        'The hall’s screens play this as a Fade, so that LIVE shows what they show.',
      );
    for (const kind of ['crash-zoom', 'impact-cut', 'soft-flare'])
      expect(transitionNote31(kind), kind).toMatch(/^The hall’s screens play this as a Fade/u);
    // Every screen moves calmly, and nothing in the app changes that (main/looks/look-service.ts): it names no choice.
    const fades = TRANSITION_KINDS.filter((kind) => transitionNote31(kind)?.startsWith('The hall’s screens'));
    expect(fades).toHaveLength(12);
    for (const kirtan of [false, true])
      for (const kind of fades)
        expect(resolveTransitionKind(kind, { movement: 'calm', kirtan }), kind).toBe('dissolve');
    const moves = TRANSITION_KINDS.filter(
      (kind) => !fades.includes(kind) && !['cut', 'dissolve'].includes(kind),
    );
    // The nine that always moved there, and the 44 that play since alpha.31.
    expect(moves).toHaveLength(BIG_MOMENTS_30.length + 1 + 9 + 44);
    const policy = { movement: 'calm', prefersReducedMotion: false, sharedRefrain: true } as const;
    for (const kind of moves)
      expect(
        drawnSlideTransition({
          fading: true,
          requested: kind,
          requestedMs: 500,
          native: false,
          // Refrain hold is a kirtan’s: on any other slide it is Focus pull.
          kirtan: kind === 'refrain-hold',
          policy,
        }).kind,
        kind,
      ).toBe(kind);
    expect(transitionNote31('curved-reveal')).toBe(
      'The next slide comes up from below behind a curve, its picture too. With reduced motion, or on a slow computer, it is a Fade.',
    );
    expect(transitionNote31('words')).toBe(
      'For titles and announcements: a kirtan’s slides play it as Line cascade.',
    );
    expect(resolveTransitionKind('words', { movement: 'calm', kirtan: true })).toBe('line-cascade');
    for (const kind of ['none', 'cut', 'deck', 'dissolve']) expect(transitionNote31(kind)).toBeNull();
    const html = draw('whirlwind');
    expect(html).toContain(`aria-description="${whirlwind}"`);
    expect(html).toMatch(
      new RegExp(`data-testid="transition-gallery-note"><b>Whirlwind</b>.*${whirlwind}`, 'u'),
    );
  });
});

describe('the list that opens it', () => {
  const list = (repeat = false) =>
    renderToStaticMarkup(
      <TransitionSelect31
        value="cut"
        data-testid="a-transition"
        repeat={repeat}
        plain={repeat ? [] : plain}
        onChoose={nothing}
      />,
    );
  const values = (html: string) => [...html.matchAll(/<option value="([^"]+)"/gu)].map((match) => match[1]);

  it('is still the same list, with the same values in the same order', () => {
    const html = list();
    expect(html).toMatch(/<select[^>]*data-testid="a-transition"[^>]*aria-haspopup="dialog"/u);
    expect(values(html).slice(0, 3)).toEqual(['none', 'cut', 'dissolve']);
    expect(new Set(values(html))).toEqual(new Set(['none', ...TRANSITION_KINDS]));
    expect(html).toContain(
      `<optgroup label="Big moments"><option value="gold-dust">${TRANSITION_NAMES['gold-dust']}`,
    );
  });

  it('a Repeat Slides playlist’s has its own Cut, once', () => {
    expect(values(list(true)).filter((value) => value === 'cut')).toHaveLength(1);
    expect(values(list(true))[0]).toBe('dissolve');
  });
});
