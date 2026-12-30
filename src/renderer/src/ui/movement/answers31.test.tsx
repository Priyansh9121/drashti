import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteShowChange } from '../../engine/show-changed';
import { CannotPlayBadge } from '../../library/list/MediaList';
import { Words31 } from './Answers31';
import { Button } from '../buttons/Button';
import type * as Paint from '../buttons/ConsoleButtonPaint';
import { menuButtonNow, noteMenuButton, onlyCloses } from '../dialogs/Menu';
import type * as Motion from '../buttons/use-console-motion';

/** The parts that answer (alpha.31), as they are drawn where the window's motion is on. */
const now = vi.hoisted(() => ({ done: false, state: 'converting' }));
vi.mock('../buttons/use-console-motion', async (original) => ({
  ...(await original<typeof Motion>()),
  useConsoleMotion30: () => true,
}));
vi.mock('../buttons/ConsoleButtonPaint', async (original) => {
  const real = await original<typeof Paint>();
  return {
    ...real,
    useButtonPaint30: (work: Paint.ButtonWork30) => ({ ...real.useButtonPaint30(work), done: now.done }),
  };
});
vi.mock('../../library/videos/convert-store', async (original) => ({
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
    expect(renderToStaticMarkup(<Words31>Saving…</Words31>)).toContain('data-work-light');
    expect(renderToStaticMarkup(<Words31 working>Importing</Words31>)).toContain('data-work-light');
    expect(renderToStaticMarkup(<Words31 working={false}>Converting…</Words31>)).not.toContain(
      'data-work-light',
    );
  });
  it('is not over a conversion that waits for the show to end', () => {
    now.state = 'converting';
    expect(renderToStaticMarkup(<CannotPlayBadge mediaId="m" />)).toContain('data-work-light');
    now.state = 'waiting';
    const waits = renderToStaticMarkup(<CannotPlayBadge mediaId="m" />);
    expect(waits).toContain('Converting…');
    expect(waits).not.toContain('data-work-light');
  });
});

it('words that say work right after the show changed have no light', () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000);
  noteShowChange();
  const words = <Words31>Saving…</Words31>;
  clock.mockReturnValue(10_800);
  expect(renderToStaticMarkup(words)).toContain('data-working');
  expect(renderToStaticMarkup(words)).not.toContain('data-work-light');
  clock.mockReturnValue(10_801);
  expect(renderToStaticMarkup(words)).toContain('data-work-light');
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
  /** A button of a menu or of something else; `says` its menu is open (aria-expanded), as MenuButton does. */
  class Part {
    constructor(
      readonly menu: boolean,
      readonly says = false,
    ) {}
    closest(selector: string) {
      return this.menu && selector === "[aria-haspopup='menu']" ? this : null;
    }
    matches(selector: string) {
      return this.says && selector === "[aria-expanded='true']";
    }
    contains(one: unknown) {
      return one === this;
    }
  }
  const note = (type: string, target: Part) => noteMenuButton({ type, target: target as never });
  const press = (button: Part, opener: Element | null = null) => {
    vi.stubGlobal('Element', Part);
    const heard = new Map<string, (event: unknown) => void>();
    onlyCloses(
      button as never,
      {
        addEventListener: (name: string, does: never) => void heard.set(name, does),
        removeEventListener: (name: string) => void heard.delete(name),
      } as never,
      opener,
    );
    const click = (target: unknown, detail = 1) => {
      const stopPropagation = vi.fn();
      heard.get('click')?.({ target, detail, stopPropagation });
      return stopPropagation.mock.calls.length > 0;
    };
    return { heard, click };
  };
  it('only closes it: the click does not open it again', () => {
    const button = new Part(true, true);
    const { click, heard } = press(button);
    expect(click(button)).toBe(true);
    expect(click(new Part(false))).toBe(false);
    // From the keyboard it is a press of its own.
    expect(click(button, 0)).toBe(false);
    heard.get('pointerdown')?.({});
    expect(heard.has('click')).toBe(false);
  });
  /** Where these buttons are written. */
  const MENUS = import.meta.glob<string>(
    [
      '../../editor/AddTools.tsx',
      '../../editor/tools/InsertTools.tsx',
      '../../editor/tools/WordsGroup.tsx',
      '../../playlists/panel/PlaylistPanel.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
  );
  it.each([
    ['Insert’s Icon', 'editor/tools/InsertTools.tsx', 'data-testid="add-icon"'],
    ['Add, and Add picture, shape and timer', 'editor/AddTools.tsx', 'testId={testId}'],
    ['Words’ kinds of bullet', 'editor/tools/WordsGroup.tsx', 'data-testid="words-bullets-menu"'],
    ['Words’ kinds of numbering', 'editor/tools/WordsGroup.tsx', 'data-testid="words-numbers-menu"'],
    ['a playlist’s More', 'playlists/panel/PlaylistPanel.tsx', 'label={`More for ${node.name}`}'],
  ])('%s does not say that its menu is open, and shuts it all the same', (_, file, mark) => {
    const source = MENUS[`../../${file}`] ?? '';
    const at = source.indexOf(mark);
    expect(at).toBeGreaterThan(-1);
    const tag = source.slice(source.lastIndexOf('<', at), source.indexOf('onClick', at));
    // What it is known by (the ribbon's Tool gives its button the same for `menu`).
    expect(tag).toMatch(/aria-haspopup="menu"|^\s+menu$/mu);
    vi.stubGlobal('Element', Part);
    const button = new Part(true);
    note('click', button);
    expect(press(button, menuButtonNow()).click(button)).toBe(true);
  });
  /** Rows that have a right-click menu, and change what the hall sees or hears by one click. */
  const UP = import.meta.glob<string>(
    [
      '../../music/MusicPanel.tsx',
      '../../video-inputs/VideoInputsSection.tsx',
      '../../wallpapers/WallpapersPanel.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
  );
  it.each([
    ['an audio playlist’s sound', 'music/MusicPanel.tsx', 'aria-label={`Play from ${t.name}`}'],
    ['a video input', 'video-inputs/VideoInputsSection.tsx', 'data-testid="video-input-show"'],
    ['a wallpaper', 'wallpapers/WallpapersPanel.tsx', 'data-testid="wallpaper-tile"'],
  ])('%s is not put up by the press that shuts a menu', (_, file, mark) => {
    const source = UP[`../../${file}`] ?? '';
    const at = source.indexOf(mark);
    expect(at).toBeGreaterThan(-1);
    expect(source.slice(source.lastIndexOf('<button', at), source.indexOf('onClick', at))).toMatch(
      /^\s+data-puts-up/mu,
    );
  });
  it('is another button’s own, another menu’s too: that one opens at the same press', () => {
    expect(press(new Part(false)).heard.size).toBe(0);
    vi.stubGlobal('Element', Part);
    note('click', new Part(true));
    expect(press(new Part(true), menuButtonNow()).heard.size).toBe(0);
  });
  it.each(['pointerdown', 'keydown', 'contextmenu'])(
    'a menu that comes of a %s since then is not that button’s',
    (type) => {
      vi.stubGlobal('Element', Part);
      const button = new Part(true);
      note('click', button);
      note(type, button);
      expect(menuButtonNow()).toBeNull();
      expect(press(button, menuButtonNow()).heard.size).toBe(0);
    },
  );
});
