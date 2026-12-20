import { describe, expect, it, vi } from 'vitest';
import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/ipc';
import { registerCaptionCleanIpc } from './caption-clean-ipc';
const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (key: string, fn: (...args: unknown[]) => unknown) => handlers.set(key, fn),
}));

describe('video caption file filtering remains editable only by the operator', () => {
  it('refuses every unauthorized read and mutation without reading private words', () => {
    const service = { view: vi.fn(), set: vi.fn(), importFile: vi.fn(), exportFile: vi.fn() };
    registerCaptionCleanIpc({ fromOperator: () => false, service });
    for (const key of [
      IPC.captionClean.view,
      IPC.captionClean.set,
      IPC.captionClean.import,
      IPC.captionClean.export,
    ]) {
      handlers.get(key)?.({} as IpcMainInvokeEvent, []);
    }
    for (const fn of Object.values(service)) expect(fn).not.toHaveBeenCalled();
  });
  it('preserves the operator list and CSV import/export operations', () => {
    const view = { words: [], own: { gu: 0, hi: 0, sa: 0, en: 0 }, leftOut: 0 };
    const service = { view: vi.fn(() => view), set: vi.fn(), importFile: vi.fn(), exportFile: vi.fn() };
    registerCaptionCleanIpc({ fromOperator: () => true, service });
    const event = {} as IpcMainInvokeEvent;
    expect(handlers.get(IPC.captionClean.view)?.(event)).toEqual(view);
    const words = [{ language: 'en', word: 'placeholder' }];
    handlers.get(IPC.captionClean.set)?.(event, words);
    handlers.get(IPC.captionClean.import)?.(event);
    handlers.get(IPC.captionClean.export)?.(event);
    expect(service.set).toHaveBeenCalledWith(words);
    expect(service.importFile).toHaveBeenCalledOnce();
    expect(service.exportFile).toHaveBeenCalledOnce();
  });
});
