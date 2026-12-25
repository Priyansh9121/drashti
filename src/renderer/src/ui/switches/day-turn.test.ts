import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOLLOW, type AppearanceView } from '../../../../shared/appearance/colours/appearances';

/* What a press of the sun switch does with no showpiece: live, by key, or on a computer that keeps still. */
vi.mock('../../motion/showpieces/showpiece', () => ({ showpiece31: () => false }));
/** A hand presses it, on a computer that moves; else by key or still. */
let byHand = false;
vi.mock('../../motion/answers/answers', () => ({ answering31: () => byHand }));
let glided: () => void = () => undefined;
const glideDay = vi.fn((_on: Element, _stop: number) => new Promise<void>((ends) => (glided = ends)));
vi.mock('./day-crossing', () => ({ glideDay, crossDay: vi.fn(), near: vi.fn() }));

const LIST = [
  { id: 's75', name: 'Palace Sunrise', base: 'light' },
  { id: 's83', name: 'Pearl Night', base: 'dark' },
  { id: 's10', name: 'Placeholder colour', base: 'dark' },
];
let choice = 's10';
let answers = true;
const choose = vi.fn((id: string) => {
  if (answers) choice = id;
  return Promise.resolve(answers ? { ok: true } : { ok: false, message: 'Placeholder' });
});
const view = () =>
  ({ choice, shown: choice === FOLLOW ? 's83' : choice, list: LIST, own: [] }) as unknown as AppearanceView;
const on = {} as Element;
/** Who waits for the window's next colour. */
let coloured: (() => void)[] = [];

beforeEach(async () => {
  answers = true;
  byHand = false;
  choose.mockClear();
  glideDay.mockClear();
  vi.stubGlobal('window', { drashti: { appearance: { choose, view: () => Promise.resolve(view()) } } });
  vi.stubGlobal('document', { querySelectorAll: () => [], querySelector: () => null, documentElement: {} });
  coloured = [];
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(private readonly heard: () => void) {}
      observe() {
        coloured.push(this.heard);
      }
      disconnect() {
        coloured = coloured.filter((one) => one !== this.heard);
      }
    },
  );
  const { useNotice } = await import('../../operator/notices/notice-store');
  useNotice.setState({ text: null, undo: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function press(from: string, stop: number) {
  choice = from;
  const { useAppearance } = await import('../../appearance/appearance-store');
  const { useNotice } = await import('../../operator/notices/notice-store');
  const { turnTo } = await import('./day-turn');
  useAppearance.setState({ view: view(), going: null });
  const turned = turnTo(stop, on);
  expect(useAppearance.getState().going).toBe(['s75', 's82', 's92', 's83'][stop]);
  await turned;
  expect(useAppearance.getState().going).toBeNull();
  return useNotice;
}

describe('a press of the sun switch', () => {
  it('chooses the stop’s colour once, and says nothing between two stops', async () => {
    const notice = await press('s75', 3);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    expect(notice.getState().text).toBeNull();
  });

  it('has the knob glide under a hand, live too, and the colour asked for in the press itself', async () => {
    byHand = true;
    choice = 's82';
    const { useAppearance } = await import('../../appearance/appearance-store');
    const { turnTo } = await import('./day-turn');
    useAppearance.setState({ view: view(), going: null });
    const turned = turnTo(3, on);
    // Before anything is waited for: the window's colours come as soon as with a plain change.
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    await vi.waitFor(() => {
      expect(glideDay).toHaveBeenCalledExactlyOnceWith(on, 3);
    });
    // It is on its way until the knob is there: nothing puts it to its place before.
    await new Promise((next) => setTimeout(next, 5));
    expect(useAppearance.getState().going).toBe('s83');
    glided();
    await turned;
    expect(useAppearance.getState().going).toBeNull();
  });

  it('for a key, and on a computer that keeps still, has the knob there at once', async () => {
    await press('s75', 3);
    expect(glideDay).not.toHaveBeenCalled();
  });

  it('lets the knob back to its own stop without choosing its colour again', async () => {
    byHand = true;
    glideDay.mockImplementationOnce(() => Promise.resolve());
    await press('s83', 3);
    expect(glideDay).toHaveBeenCalledOnce();
    expect(choose).not.toHaveBeenCalled();
  });

  it('says what another colour was, and Undo brings it back', async () => {
    const notice = await press('s10', 0);
    expect(notice.getState().text).toBe('Palace Sunrise, in place of Placeholder colour.');
    expect(notice.getState().undo?.text).toBe(notice.getState().text);
    notice.getState().undo?.run?.();
    await vi.waitFor(() => {
      expect(choose).toHaveBeenLastCalledWith('s10');
    });
  });

  it('leaves the computer’s own setting and says so, with the way back', async () => {
    const notice = await press(FOLLOW, 0);
    expect(notice.getState().text).toBe('Palace Sunrise. Drashti no longer follows the computer.');
    notice.getState().undo?.run?.();
    await vi.waitFor(() => {
      expect(choose).toHaveBeenLastCalledWith(FOLLOW);
    });
  });

  it('says so when the colour that Undo would bring back was deleted meanwhile', async () => {
    const notice = await press('s10', 0);
    answers = false;
    const back = notice.getState().undo;
    // As its key does (StatusBar.tsx).
    notice.setState({ text: null, undo: null });
    back?.run?.();
    await vi.waitFor(() => {
      expect(notice.getState().text).toBe('Placeholder colour is no longer there: Palace Sunrise stays.');
    });
    // There is nothing to take back, and nothing to report either (StatusBar.tsx).
    expect(notice.getState().undo).toMatchObject({ text: notice.getState().text, run: undefined });
  });

  it('is gone from the notices with the next colour, whoever chooses it, and takes no other notice with it', async () => {
    const notice = await press('s10', 0);
    expect(notice.getState().text).not.toBeNull();
    for (const heard of [...coloured]) heard();
    expect(notice.getState()).toMatchObject({ text: null, undo: null });
    expect(coloured).toEqual([]);

    await press('s10', 0);
    notice.setState({ text: 'Placeholder words about the show.' });
    for (const heard of [...coloured]) heard();
    expect(notice.getState().text).toBe('Placeholder words about the show.');
  });

  it('leaves a notice that stands there, which may be about the show, and takes the place of its own', async () => {
    const { useNotice } = await import('../../operator/notices/notice-store');
    useNotice.setState({ text: 'Placeholder words about the show.' });
    await press('s10', 0);
    expect(useNotice.getState()).toMatchObject({ text: 'Placeholder words about the show.', undo: null });
    useNotice.setState({ text: null });
    await press('s10', 0);
    await press(FOLLOW, 0);
    expect(useNotice.getState().text).toBe('Palace Sunrise. Drashti no longer follows the computer.');
  });

  it('that could not be done leaves the colour, and offers no way back from it', async () => {
    answers = false;
    const notice = await press('s10', 0);
    expect(notice.getState().text).toBeNull();
  });
});
