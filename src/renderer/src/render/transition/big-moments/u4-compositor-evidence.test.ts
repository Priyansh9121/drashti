import type { ElectronApplication, Page } from '@playwright/test';
import { expect, it } from 'vitest';
import { captureU4Compositor } from '../../../../../../tests/e2e/old-probes/u4-compositor-evidence';

/** Execute the actual Main closures against a debugger lifecycle; only the DOM rectangle is a fixture. */
function fixture(mode: 'normal' | 'detach-throws' | 'start-rejects') {
  type Listener = (event: unknown, method: string, params: Record<string, unknown>) => void;
  class Debugger {
    listener: Listener | null = null;
    on(event: string, listener: Listener) {
      if (event === 'message') this.listener = listener;
    }
    removeListener(event: string, listener: Listener) {
      if (event === 'message' && this.listener === listener) this.listener = null;
    }
    attached = false;
    attach() {
      this.attached = true;
    }
    isAttached() {
      return this.attached;
    }
    detach() {
      this.attached = false;
      if (mode === 'detach-throws') throw new Error('owned detach failed');
    }
    sendCommand(method: string): Promise<void> {
      if (method === 'Page.startScreencast') {
        for (let i = 0; i < 2; i++)
          this.listener?.({}, 'Page.screencastFrame', {
            data: `retained-frame-${i}`,
            sessionId: i,
            metadata: { timestamp: Date.now() / 1000 },
          });
        if (mode === 'start-rejects') return Promise.reject(new Error('start rejected after frames'));
      }
      return Promise.resolve();
    }
  }
  const window = { webContents: { debugger: new Debugger() } };
  const app = {
    browserWindow: () =>
      Promise.resolve({
        evaluate: <R>(callback: (w: typeof window) => R) => Promise.resolve(callback(window)),
      }),
  } as unknown as ElectronApplication;
  const page = {
    getByTestId: () => ({
      evaluate: () =>
        Promise.resolve({
          x: 0,
          y: 0,
          width: 320,
          height: 180,
          viewportWidth: 320,
          viewportHeight: 180,
        }),
    }),
  } as unknown as Page;
  return { app, page };
}

it.each(['normal', 'detach-throws', 'start-rejects'] as const)(
  'keeps actual accumulated frame receipts when the debugger lifecycle is %s',
  async (mode) => {
    const { app, page } = fixture(mode);
    const capture = await captureU4Compositor(app, page, 'hall');
    const receipt = await capture.stop();
    expect('frames' in receipt ? receipt.frames.map((frame) => frame.data) : []).toEqual([
      'retained-frame-0',
      'retained-frame-1',
    ]);
    if (mode !== 'normal') {
      expect('errors' in receipt ? receipt.errors.join(' ') : receipt.error).toContain(
        mode === 'detach-throws' ? 'owned detach failed' : 'start rejected after frames',
      );
    }
  },
);
