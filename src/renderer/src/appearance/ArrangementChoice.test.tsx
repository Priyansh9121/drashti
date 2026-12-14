import {
  Children,
  createElement,
  isValidElement,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import type * as ReactModule from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ArrangementChoice } from './ArrangementChoice';

vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useId: () => 'arrangement-choice-test',
}));

const ids = [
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
] as const;

interface ChoiceElementProps {
  children?: ReactNode;
  role?: string;
  'data-testid'?: string;
  onClick?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

function elements(node: ReactNode): ReactElement<ChoiceElementProps>[] {
  if (!isValidElement<ChoiceElementProps>(node)) return [];
  return [node, ...Children.toArray(node.props.children).flatMap(elements)];
}

describe('the separate controlled Arrangement setting', () => {
  it('offers exactly all twenty approved arrangement ids, with one chosen radio and one Tab stop', () => {
    const markup = renderToStaticMarkup(
      createElement(ArrangementChoice, { arrangement: 'studio', onChoose: () => undefined }),
    );
    expect(markup).toContain('data-testid="appearance-arrangement"');
    expect(markup.match(/data-arrangement-choice="[^"]+"/gu)).toEqual(
      ids.map((id) => `data-arrangement-choice="${id}"`),
    );
    expect(markup.match(/role="radio"/gu)).toHaveLength(20);
    expect(markup.match(/aria-checked="true"/gu)).toHaveLength(1);
    expect(markup.match(/tabindex="0"/gu)).toHaveLength(1);
    expect(markup).toMatch(/aria-checked="true"[^>]*data-testid="arrangement-choice-studio"/u);
  });

  it('never relabels density or installs colour/motion policy through the selector', () => {
    const markup = renderToStaticMarkup(
      createElement(ArrangementChoice, { arrangement: 'console', onChoose: () => undefined }),
    );
    expect(markup).toContain('Arrangement');
    expect(markup).toContain('Console and paper');
    expect(markup).not.toMatch(/data-layout-choice|data-motion-choice|data-combination-choice/u);
  });

  it('delegates a new choice once, leaves the controlled value alone and ignores the already chosen radio', () => {
    const onChoose = vi.fn();
    const props = Object.freeze({ arrangement: 'console' as const, onChoose });
    const tree = elements(ArrangementChoice(props));
    const current = tree.find((node) => node.props['data-testid'] === 'arrangement-choice-console');
    const mirror = tree.find((node) => node.props['data-testid'] === 'arrangement-choice-mirror');
    expect(current).toBeDefined();
    expect(mirror).toBeDefined();
    current?.props.onClick?.();
    expect(onChoose).not.toHaveBeenCalled();
    mirror?.props.onClick?.();
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('mirror');
    expect(props.arrangement).toBe('console');
  });

  for (const [key, expected, position] of [
    ['ArrowRight', 'night', 1],
    ['ArrowLeft', 'paired-bays', 19],
    ['End', 'paired-bays', 19],
  ] as const) {
    it(`${key} chooses the expected arrangement and moves focus to its single radio stop`, () => {
      const onChoose = vi.fn();
      const tree = elements(ArrangementChoice({ arrangement: 'console', onChoose }));
      const group = tree.find((node) => node.props.role === 'radiogroup');
      expect(group?.props.onKeyDown).toBeTypeOf('function');
      const radios = ids.map(() => ({ focus: vi.fn() }));
      const preventDefault = vi.fn();
      group?.props.onKeyDown?.({
        key,
        preventDefault,
        currentTarget: { querySelectorAll: () => radios },
      } as unknown as KeyboardEvent<HTMLElement>);
      expect(onChoose).toHaveBeenCalledExactlyOnceWith(expected);
      expect(preventDefault).toHaveBeenCalledOnce();
      for (const [at, radio] of radios.entries())
        expect(radio.focus).toHaveBeenCalledTimes(at === position ? 1 : 0);
    });
  }
});
