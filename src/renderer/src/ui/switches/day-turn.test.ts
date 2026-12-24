import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOLLOW, type AppearanceView } from '../../../../shared/appearance/appearances';

/* What a press of the sun switch does with nothing to show for it: by key, live, or on a computer that keeps still. */
vi.mock('../../motion/showpiece31', () => ({ showpiece31: () => false }));

const LIST = [
  { id: 's75', name: 'Palace Sunrise', base: 'light' },
  { id: 's83', name: 'Eclipse Night', base: 'dark' },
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

beforeEach(async () => {
  answers = true;
  choose.mockClear();
  vi.stubGlobal('window', { drashti: { appearance: { choose, view: () => Promise.resolve(view()) } } });
  vi.stubGlobal('document', { querySelectorAll: () => [], querySelector: () => null });
  const { useNotice } = await import('../../operator/notice-store');
  useNotice.setState({ text: null, undo: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function press(from: string, stop: number) {
  choice = from;
  const { useAppearance } = await import('../../appearance/appearance-store');
  const { useNotice } = await import('../../operator/notice-store');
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

  it('says what another colour was, and Undo brings it back', async () => {
    const notice = await press('s10', 0);
    expect(notice.getState().text).toBe('Palace Sunrise, in place of Placeholder colour.');
    expect(notice.getState().undo?.text).toBe(notice.getState().text);
    notice.getState().undo?.run();
    await vi.waitFor(() => {
      expect(choose).toHaveBeenLastCalledWith('s10');
    });
  });

  it('leaves the computer’s own setting and says so, with the way back', async () => {
    const notice = await press(FOLLOW, 0);
    expect(notice.getState().text).toBe('Palace Sunrise. Drashti no longer follows the computer.');
    notice.getState().undo?.run();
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
    back?.run();
    await vi.waitFor(() => {
      expect(notice.getState().text).toBe('Placeholder colour is no longer there: Palace Sunrise stays.');
    });
    expect(notice.getState().undo).toBeNull();
  });

  it('leaves a notice that stands there, which may be about the show, and takes the place of its own', async () => {
    const { useNotice } = await import('../../operator/notice-store');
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
