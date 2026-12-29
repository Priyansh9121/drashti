import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StreamStatus } from '../../../../shared/stream/stream';
import { endWindow, freshWindow } from '../../help/fresh-window';

async function draw(state: StreamStatus['recording']['state']) {
  freshWindow('pro', false);
  const status = {
    live: { state: 'off', since: null, destinations: [] },
    // As Main keeps it: when it began stays with a recording that has stopped.
    recording: { kind: 'video', state, since: Date.now() - 90_000 },
    lastCompletion: { id: 'placeholder', kind: 'video', elapsedMs: 65_000, location: '', canOpen: true },
  } as unknown as StreamStatus;
  vi.doMock('../../stream/stream-store', async (original) => {
    const { create } = await import('zustand');
    return { ...(await original<object>()), useStream: create(() => ({ status })) };
  });
  const { TopCard } = await import('./TopCard');
  return renderToStaticMarkup(createElement(TopCard, { id: 'stream', platform: 'darwin' }));
}

afterEach(() => {
  vi.doUnmock('../../stream/stream-store');
  endWindow();
});

describe('the Stream key’s card and a recording', () => {
  it('times one that runs', async () => {
    const html = await draw('recording');
    expect(html).toContain('Recording for');
    expect(html).not.toContain('Last recording');
  });

  it('says how long the last one was once it has stopped, and times nothing', async () => {
    const html = await draw('off');
    expect(html).toContain('Last recording');
    expect(html).toContain('1:05');
    expect(html).not.toContain('Recording for');
  });
});
