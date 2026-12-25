import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CommandResult } from '../../../../shared/engine/commands';
import { dispatch } from '../actions';
import { tell, useNotice } from './notice-store';

/*
 * What Drashti says by itself (the stream stopped, a disk nearly full) stays until it is put away (alpha.31): the next
 * press of Next took it down, read or not. What a press was told goes with the next one that works, as ever.
 */
// Seen by the window already, so no press waits for it.
const DONE: CommandResult = { ok: true, changed: true, rev: -1 };
let result: CommandResult = DONE;
const press = (answer: CommandResult) => {
  result = answer;
  return dispatch({ type: 'next' });
};
const REFUSED = { ok: false, message: 'Placeholder refusal' } as CommandResult;
const said = () => useNotice.getState().text;

beforeEach(() => {
  vi.stubGlobal('window', { drashti: { engine: { dispatch: () => Promise.resolve(result) } } });
  useNotice.setState({ text: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('a press that works takes down what a press was told, never what Drashti says by itself', async () => {
  await press(REFUSED);
  expect(said()).toBe('Placeholder refusal');
  await press(DONE);
  expect(said()).toBeNull();
  for (const text of ['Placeholder imported.', 'Press Enter again to switch to Pro Mode.']) {
    useNotice.setState({ text });
    await press(DONE);
    expect(said()).toBeNull();
  }

  tell('Placeholder: the stream stopped.');
  await press(DONE);
  await press(DONE);
  expect(said()).toBe('Placeholder: the stream stopped.');
  // Why a press did nothing is said all the same, and goes as it does.
  await press(REFUSED);
  expect(said()).toBe('Placeholder refusal');
  await press(DONE);
  expect(said()).toBeNull();
});

it('a trimmed copy ready in Media keeps its Show in Media through a press', async () => {
  tell('Placeholder copy ready.', 'm1');
  await press(DONE);
  expect(useNotice.getState()).toMatchObject({
    text: 'Placeholder copy ready.',
    media: { text: 'Placeholder copy ready.', mediaId: 'm1' },
  });
  tell('Placeholder: nearly full.');
  expect(useNotice.getState().media).toBeNull();
});
