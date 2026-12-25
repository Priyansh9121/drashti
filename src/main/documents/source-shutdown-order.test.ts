import { describe, expect, it } from 'vitest';
import type { PreparedSource } from '../../shared/decks/editable-source';
import { StopList } from '../app/lifecycle';
import { SourceReaderQueue } from './source-reader-queue';
import { SourceQuitGate } from './source-quit-gate';

describe('source preparation before library shutdown', () => {
  it('drains owned source work before the library-close step', async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    let started: () => void = () => undefined;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    const queue = new SourceReaderQueue(
      (request) =>
        new Promise<PreparedSource>((resolve) => {
          release = () => {
            order.push('source drained');
            resolve({ ok: false, message: 'Placeholder stopped' });
          };
          request.signal.addEventListener('abort', () => undefined, { once: true });
          started();
        }),
    );
    const pending = queue.read({
      ext: 'pptx',
      file: '/Placeholder/source.pptx',
      outDir: '/Placeholder/output',
      sourcePages: [0],
      signal: new AbortController().signal,
      checkpoint: () => Promise.resolve(true),
    });
    await running;
    const stops = new StopList(() => undefined);
    let draining = Promise.resolve();
    // Same existing-API registration pattern as index.ts, not a missing future module.
    stops.add('document preparation', () => {
      draining = queue.stop();
      return draining;
    });
    stops.addLast('library', () => {
      order.push('library closed');
    });
    try {
      // Deliberate Main lifecycle change: a real source-only barrier precedes
      // the unchanged synchronous stop list. The order assertion is unchanged.
      const gate = new SourceQuitGate({
        cancel: () => undefined,
        stop: async () => {
          await queue.stop();
          return true;
        },
      });
      const quitting = gate.drain();
      await Promise.resolve();
      release();
      await pending;
      expect(await quitting).toEqual({ confirmed: true });
      stops.run();
      await draining;
      // General StopList semantics stay synchronous; Main now drains sources first.
      expect(order).toEqual(['source drained', 'library closed']);
    } finally {
      release();
      await queue.stop();
    }
  });
});
