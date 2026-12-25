import { afterEach, expect, it, vi } from 'vitest';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../../../shared/engine/state';
import type { VideoCue } from '../../../../shared/video-and-sound/video-cue';

const cue = (id = 'current'): VideoCue => ({
  id,
  label: 'Placeholder video',
  playlist: null,
  required: ['hall', 'stream'],
  ready: ['hall', 'stream'],
  background: {
    kind: 'media',
    mediaId: 'placeholder',
    media: 'video',
    fit: 'fit',
    loop: false,
    startedAt: 1,
    cueId: id,
  },
});
const ui = { openScreens: () => undefined, showKeys: () => undefined };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setup() {
  vi.resetModules();
  const send = vi.fn().mockResolvedValue({ ok: true, changed: true, rev: 1 });
  vi.stubGlobal('window', { drashti: { engine: { dispatch: send } } });
  const actions = await import('../actions');
  const { useEngine } = await import('../../engine/engine-store');
  const { useMode } = await import('../top-bar/mode-store');
  const { usePractice } = await import('../../practice/practice-store');
  useMode.setState({ mode: 'pro' });
  usePractice.setState({ on: false });
  const setCue = (videoCue: VideoCue | null) =>
    useEngine.setState({ state: { ...initialEngineState(), videoCue }, rev: 1 });
  setCue(cue());
  return { ...actions, send, setCue, useMode, usePractice };
}

it('Go dispatches the current ready manual cue through the actual serialized action', async () => {
  const { runAction, send } = await setup();
  await runAction('goVideoCue', ui);
  expect(send.mock.calls).toEqual([[{ type: 'goVideoCue', cueId: 'current' }]]);
});

it('uses the supported engine mirror when the drawing snapshot still shows an older cue', async () => {
  const { runAction, send } = await setup();
  const { connectEngineSource, useEngine } = await import('../../engine/engine-store');
  connectEngineSource({
    onMessage: (receive) =>
      receive({
        kind: 'snapshot',
        version: ENGINE_STATE_VERSION,
        rev: 1,
        sentAt: 0,
        state: { ...initialEngineState(), videoCue: cue('current-mirror') },
      }),
    resync: vi.fn(),
  });
  useEngine.setState({ state: { ...initialEngineState(), videoCue: cue('old-drawing') } });
  await runAction('goVideoCue', ui);
  expect(send.mock.calls).toEqual([[{ type: 'goVideoCue', cueId: 'current-mirror' }]]);
});

it('missing, unready, failed and automatic cues never dispatch', async () => {
  const { runAction, send, setCue } = await setup();
  for (const candidate of [
    null,
    { ...cue(), ready: ['hall'] },
    { ...cue(), error: 'Placeholder failure' },
    { ...cue(), automatic: { from: 'previous', at: 1000, durationMs: 500 } },
  ]) {
    setCue(candidate);
    await runAction('goVideoCue', ui);
  }
  expect(send).not.toHaveBeenCalled();
});

it('practice, Simple Mode and an unknown mode cannot start the hall cue, including the Simple action path', async () => {
  const { runAction, runSimpleAction, send, usePractice, useMode } = await setup();
  usePractice.setState({ on: true });
  await runAction('goVideoCue', ui);
  usePractice.setState({ on: false });
  for (const mode of ['simple', null] as const) {
    useMode.setState({ mode });
    await runAction('goVideoCue', ui);
  }
  useMode.setState({ mode: 'pro' });
  await runSimpleAction('goVideoCue', () => Promise.resolve());
  expect(send).not.toHaveBeenCalled();
});

it('queued Go reads the new cue id when its turn executes and waits for the preceding command', async () => {
  const { runAction, runInTurn, send, setCue } = await setup();
  let release!: () => void;
  const prior = runInTurn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const go = runAction('goVideoCue', ui);
  await vi.waitFor(() => expect(release).toBeTypeOf('function'));
  expect(send).not.toHaveBeenCalled();
  setCue(cue('replacement'));
  release();
  await prior;
  await go;
  expect(send.mock.calls).toEqual([[{ type: 'goVideoCue', cueId: 'replacement' }]]);
});

it('queued Go rechecks practice at execution time', async () => {
  const { runAction, runInTurn, send, usePractice } = await setup();
  let release!: () => void;
  const prior = runInTurn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const go = runAction('goVideoCue', ui);
  await vi.waitFor(() => expect(release).toBeTypeOf('function'));
  usePractice.setState({ on: true });
  release();
  await prior;
  await go;
  expect(send).not.toHaveBeenCalled();
});

it('the strip’s direct Go and Cancel commands never reach the hall while practising', async () => {
  const { dispatch, send, usePractice } = await setup();
  const { useEngine } = await import('../../engine/engine-store');
  const before = useEngine.getState().state;
  usePractice.setState({ on: true });
  await dispatch({ type: 'goVideoCue', cueId: 'current' });
  await dispatch({ type: 'cancelVideoCue' });
  expect(send).not.toHaveBeenCalled();
  expect(useEngine.getState().state).toEqual(before);
});

it('the strip’s normal and automatic Go and Cancel commands keep their supported dispatch outside practice', async () => {
  const { dispatch, send, setCue } = await setup();
  for (const automatic of [false, true]) {
    setCue({
      ...cue(),
      ...(automatic ? { automatic: { from: 'previous', at: 1000, durationMs: 500 } } : {}),
    });
    await dispatch({ type: 'goVideoCue', cueId: 'current' });
    await dispatch({ type: 'cancelVideoCue' });
  }
  expect(send.mock.calls).toEqual([
    [{ type: 'goVideoCue', cueId: 'current' }],
    [{ type: 'cancelVideoCue' }],
    [{ type: 'goVideoCue', cueId: 'current' }],
    [{ type: 'cancelVideoCue' }],
  ]);
});
