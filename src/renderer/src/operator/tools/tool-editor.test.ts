import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MessageTemplate } from '../../../../shared/messages-and-timers/messages';
import type { TimerDefinition } from '../../../../shared/messages-and-timers/timers';
import { undoRemoval, useUndo } from '../../library/undo/undo';
import { startPractice, stopPractice } from '../../practice/practice-store';
import { useNotice } from '../actions';
import { connectToolWindowChanges, openToolEditor } from './tool-windows';

/*
 * alpha.28 (P11): Messages and Timers are on the side, as Lower Thirds is. Only New message and Edit (New timer and
 * Edit) open a small window, on that one; while the practice show runs it stays closed, as the studio does (its Save
 * and show works the hall). A message changed there, or a timer deleted there, is undone here, in the operator window:
 * the small window closes as it is done.
 */

const g = globalThis as { window?: unknown };
let before: unknown;
let opened: [string, string | null][] = [];
let answer: { ok: true } | { ok: false; message: string } = { ok: true };
let changed: ((before: MessageTemplate) => void) | null = null;
let restored: (MessageTemplate | TimerDefinition)[] = [];
let removed: ((before: TimerDefinition) => void) | null = null;

beforeEach(() => {
  before = g.window;
  opened = [];
  restored = [];
  answer = { ok: true };
  changed = null;
  g.window = {
    drashti: {
      tools: {
        open: (kind: string, edit: string | null) => {
          opened.push([kind, edit]);
          return Promise.resolve(answer);
        },
        onMessageChanged: (listener: (before: MessageTemplate) => void) => {
          changed = listener;
          return () => {
            changed = null;
          };
        },
        onTimerRemoved: (listener: (before: TimerDefinition) => void) => {
          removed = listener;
          return () => {
            removed = null;
          };
        },
      },
      timers: {
        restore: (timer: TimerDefinition) => {
          restored.push(timer);
          return Promise.resolve({ ok: true, id: timer.id });
        },
      },
      messages: {
        restore: (template: MessageTemplate) => {
          restored.push(template);
          return Promise.resolve({ ok: true, id: template.id });
        },
      },
    },
  };
  useNotice.setState({ text: null });
  useUndo.setState({ stack: [], line: false });
  stopPractice();
});

afterEach(() => {
  stopPractice();
  g.window = before;
});

describe('the small window for a new or changed message or timer', () => {
  it('opens on a new one, or on the one being edited', async () => {
    await openToolEditor('messages', null);
    await openToolEditor('timers', 'clock');
    expect(opened).toEqual([
      ['messages', null],
      ['timers', 'clock'],
    ]);
    expect(useNotice.getState().text).toBeNull();
  });

  it('says why it did not open', async () => {
    answer = { ok: false, message: 'Finish the message open in its window first: save it or cancel it.' };
    await openToolEditor('messages', 'other');
    expect(useNotice.getState().text).toBe(answer.message);
  });

  it('stays closed while the practice show runs', async () => {
    startPractice();
    await openToolEditor('messages', null);
    expect(opened).toEqual([]);
    expect(useNotice.getState().text).toBe(
      'Practice is on: messages and timers work the hall’s screens. Stop practising first.',
    );
  });
});

describe('a message changed in its window', () => {
  it('is one change for Undo in the operator window, which puts it back as it was', async () => {
    const stop = connectToolWindowChanges();
    const was: MessageTemplate = {
      id: 'notice',
      name: 'Placeholder notice',
      template: 'Car {plate}',
      fields: {},
    };
    changed?.(was);
    expect(useUndo.getState().stack.map((step) => step.text)).toEqual([
      'Changed the message “Placeholder notice”',
    ]);
    expect(await undoRemoval('pro')).toBe(true);
    expect(restored).toEqual([was]);
    stop();
    expect(changed).toBeNull();
  });
});

describe('a timer deleted in its window', () => {
  it('is one change for Undo in the operator window, which puts it back under its own id', async () => {
    const stop = connectToolWindowChanges();
    const was: TimerDefinition = {
      id: 'ends',
      name: 'Placeholder ends',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    };
    removed?.(was);
    expect(useUndo.getState().stack.map((step) => step.text)).toEqual([
      'Deleted the timer “Placeholder ends”',
    ]);
    expect(await undoRemoval('pro')).toBe(true);
    expect(restored).toEqual([was]);
    stop();
    expect(removed).toBeNull();
  });
});
