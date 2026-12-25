import { describe, expect, it } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import { ipcChannelAllowed, PAGE_METHODS } from '../../shared/bridge/ipc-policy';

/*
 * alpha.28 security review (P11): Messages and Timers moved to the side, and the Tools page is now only the small
 * window a message or a timer is written in (New, Edit). Its bridge reaches what that window does: the list, saving
 * a message or a timer, deleting a timer from its Edit, and its own scoped commands. Deleting or putting back a
 * message, the start countdown, quick-bar pins and the calendar are the operator window's, and the small window never
 * asks for them; the page may not either (ipc-policy is what both the preload and the main process enforce).
 */

describe('the small New and Edit window reaches only what it does (alpha.28 security review)', () => {
  it('lists the Tools page’s methods as its code calls them', () => {
    expect([...PAGE_METHODS.tools].sort()).toEqual(
      [
        'app.getInfo',
        'app.getMode',
        'app.onModeChanged',
        'app.renderError',
        'engine.onMessage',
        'engine.snapshot',
        'engine.subscribe',
        'library.onChanged',
        'messages.list',
        'messages.create',
        'messages.update',
        'timers.create',
        'timers.update',
        'timers.remove',
        'tools.command',
      ].sort(),
    );
  });

  it('refuses it deleting or putting back a message, putting back a timer, the start countdown, quick-bar pins and the calendar', () => {
    for (const channel of [
      IPC.messages.remove,
      IPC.messages.restore,
      IPC.timers.restore,
      IPC.timers.startCountdown,
      // Gone with their buttons (the Messages window's pins, the Timers window's calendar): no page's now.
      'tools:pin-message',
      'tools:calendar',
    ])
      expect(ipcChannelAllowed('tools', channel), channel).toBe(false);
    // The operator window keeps its own.
    for (const channel of [
      IPC.messages.remove,
      IPC.messages.restore,
      IPC.timers.restore,
      IPC.timers.startCountdown,
    ])
      expect(ipcChannelAllowed('index', channel), channel).toBe(true);
  });
});
