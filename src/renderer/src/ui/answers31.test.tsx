import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteShowChange } from '../engine/show-changed';
import { CannotPlayBadge } from '../library/MediaList';
import { Words31 } from './Answers31';
import { Button } from './Button';
import type * as Paint from './ConsoleButtonPaint30';
import { onlyCloses } from './Menu';
import type * as Motion from './use-console-motion30';

/** The parts that answer (alpha.31), as they are drawn where the window's motion is on. */
const now = vi.hoisted(() => ({ done: false, state: 'converting' }));
vi.mock('./use-console-motion30', async (original) => ({
  ...(await original<typeof Motion>()),
  useConsoleMotion30: () => true,
}));
vi.mock('./ConsoleButtonPaint30', async (original) => {
  const real = await original<typeof Paint>();
  return {
    ...real,
    useButtonPaint30: (work: Paint.ButtonWork30) => ({ ...real.useButtonPaint30(work), done: now.done }),
  };
});
vi.mock('../library/convert-store', async (original) => ({
  ...(await original<object>()),
  useConvert: (pick: (state: object) => unknown) =>
    pick({ jobs: [{ id: 'j', mediaId: 'm', state: now.state, progress: null }], playsHevc: true }),
}));
afterEach(() => {
  now.done = false;
  vi.unstubAllGlobals();
});

describe('the light over words of work', () => {
  it('is on words that say it, and not where the work only waits', () => {
    expect(renderToStaticMarkup(<Words31>Saving…</Words31>)).toContain('data-work-light31');
    expect(renderToStaticMarkup(<Words31 working>Importing</Words31>)).toContain('data-work-light31');
    expect(renderToStaticMarkup(<Words31 working={false}>Converting…</Words31>)).not.toContain(
      'data-work-light31',
    );
  });
  it('is not over a conversion that waits for the show to end', () => {
    now.state = 'converting';
    expect(renderToStaticMarkup(<CannotPlayBadge mediaId="m" />)).toContain('data-work-light31');
    now.state = 'waiting';
    const waits = renderToStaticMarkup(<CannotPlayBadge mediaId="m" />);
    expect(waits).toContain('Converting…');
    expect(waits).not.toContain('data-work-light31');
  });
});

it('words that say work right after the show changed have no light', () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000);
  noteShowChange();
  const words = <Words31>Saving…</Words31>;
  clock.mockReturnValue(10_800);
  expect(renderToStaticMarkup(words)).toContain('data-working31');
  expect(renderToStaticMarkup(words)).not.toContain('data-work-light31');
  clock.mockReturnValue(10_801);
  expect(renderToStaticMarkup(words)).toContain('data-work-light31');
  clock.mockRestore();
});

it('a button whose work is done says so to a screen reader, under the name it has', () => {
  const button = (name?: string) =>
    renderToStaticMarkup(
      <Button workState="done" aria-label={name}>
        Import
      </Button>,
    );
  expect(button()).toContain('aria-label="Import"');
  now.done = true;
  expect(button()).toContain('aria-label="Import — Done"');
  expect(button('Import files')).toContain('aria-label="Import files — Done"');
});

describe('a press on the button of an open menu', () => {
  class Part {
    constructor(readonly open: boolean) {}
    closest(selector: string) {
      return this.open && selector.includes("[aria-expanded='true']") ? this : null;
    }
    contains(one: unknown) {
      return one === this;
    }
  }
  const press = (button: Part) => {
    vi.stubGlobal('Element', Part);
    const heard = new Map<string, (event: unknown) => void>();
    onlyCloses(
      button as never,
      {
        addEventListener: (name: string, does: never) => void heard.set(name, does),
        removeEventListener: (name: string) => void heard.delete(name),
      } as never,
    );
    const click = (target: unknown, detail = 1) => {
      const stopPropagation = vi.fn();
      heard.get('click')?.({ target, detail, stopPropagation });
      return stopPropagation.mock.calls.length > 0;
    };
    return { heard, click };
  };
  it('only closes it: the click does not open it again', () => {
    const button = new Part(true);
    const { click, heard } = press(button);
    expect(click(button)).toBe(true);
    expect(click(new Part(false))).toBe(false);
    // From the keyboard it is a press of its own.
    expect(click(button, 0)).toBe(false);
    heard.get('pointerdown')?.({});
    expect(heard.has('click')).toBe(false);
  });
  it('is any other button’s own', () => {
    expect(press(new Part(false)).heard.size).toBe(0);
  });
});
