import type { IpcMainInvokeEvent } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { NO_VIEW } from '../../shared/access/access-list';
import { ACCESS_AGAIN_MOST, ACCESS_ERROR_TEXT } from '../../shared/access/access-protocol';
import { IPC } from '../../shared/bridge/ipc';
import type { AccessList } from './access-list';
import { handleAccessList } from './access-list-ipc';

/*
 * The Access List's channels (Session 54, E4): only its own page is answered, and only with arguments of the
 * right shape. A request from any other page (the operator window, say) is refused before the Access List is
 * asked anything, so nothing reaches the list. The handlers are stood in for Electron's ipcMain.
 */

const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) => {
    handlers.set(channel, handler);
  },
}));

const PAGE = 7;
const OPERATOR = 1;
const from = (id: number) => ({ sender: { id } }) as unknown as IpcMainInvokeEvent;
const PERSON = 'placeholder.user@example.com';
const OTHER = 'placeholder.other@example.com';

function setUp() {
  handlers.clear();
  const asked: string[] = [];
  const done = (what: string) => {
    asked.push(what);
    return Promise.resolve({ ok: true, message: 'Done', view: NO_VIEW });
  };
  const list = {
    view: () => {
      asked.push('view');
      return { people: [], updatedAt: 1, listTime: 2, problem: null };
    },
    refresh: () => {
      asked.push('refresh');
      return Promise.resolve(NO_VIEW);
    },
    add: (f: { gmail: string; length: unknown; mode: unknown }) =>
      done(`add ${f.gmail} ${String(f.length)} ${String(f.mode)}`),
    approve: (t: string, l: unknown, m: unknown) => done(`approve ${t} ${String(l)} ${String(m)}`),
    reject: (t: string) => done(`reject ${t}`),
    revoke: (t: string) => done(`revoke ${t}`),
    again: (t: string[]) => done(`again ${t.join(' ')}`),
    regrant: (t: string, l: unknown, m: unknown) => done(`regrant ${t} ${String(l)} ${String(m)}`),
    changeLength: (t: string, l: unknown) => done(`length ${t} ${String(l)}`),
    changeMode: (t: string, m: unknown) => done(`mode ${t} ${String(m)}`),
    note: (t: string, n: string) => done(`note ${t} ${n}`),
    exportCsv: (g: string[]) => {
      asked.push(`csv ${g.join(' ')}`);
      return Promise.resolve({ ok: true, message: 'Saved' });
    },
  } as unknown as AccessList;
  handleAccessList({ list, isPage: (e) => e.sender.id === PAGE });
  const call = (channel: string, id: number, ...args: unknown[]) =>
    handlers.get(channel)?.(from(id), ...args);
  return { asked, call };
}

const refused = { ok: false, message: ACCESS_ERROR_TEXT['not-owner'], view: NO_VIEW };

describe('the Access List’s channels', () => {
  it('answer its own page', async () => {
    const { asked, call } = setUp();
    expect(call(IPC.accessList.view, PAGE)).toEqual({ people: [], updatedAt: 1, listTime: 2, problem: null });
    await call(IPC.accessList.refresh, PAGE);
    await call(IPC.accessList.add, PAGE, {
      gmail: PERSON,
      name: '',
      note: '',
      approve: false,
      length: 30,
      mode: 'simple',
    });
    await call(IPC.accessList.approve, PAGE, PERSON, 'unlimited', 'pro');
    await call(IPC.accessList.reject, PAGE, PERSON);
    await call(IPC.accessList.revoke, PAGE, PERSON);
    await call(IPC.accessList.again, PAGE, [PERSON, OTHER]);
    await call(IPC.accessList.regrant, PAGE, PERSON, 7, 'simple');
    await call(IPC.accessList.changeLength, PAGE, PERSON, 730);
    await call(IPC.accessList.changeMode, PAGE, PERSON, 'simple');
    await call(IPC.accessList.note, PAGE, PERSON, 'Placeholder note');
    await call(IPC.accessList.exportCsv, PAGE, [PERSON]);
    expect(asked).toEqual([
      'view',
      'refresh',
      `add ${PERSON} 30 simple`,
      `approve ${PERSON} unlimited pro`,
      `reject ${PERSON}`,
      `revoke ${PERSON}`,
      `again ${PERSON} ${OTHER}`,
      `regrant ${PERSON} 7 simple`,
      `length ${PERSON} 730`,
      `mode ${PERSON} simple`,
      `note ${PERSON} Placeholder note`,
      `csv ${PERSON}`,
    ]);
  });

  it('refuse every other page, asking the Access List nothing', async () => {
    const { asked, call } = setUp();
    expect(call(IPC.accessList.view, OPERATOR)).toEqual(NO_VIEW);
    expect(call(IPC.accessList.refresh, OPERATOR)).toEqual(NO_VIEW);
    expect(
      await call(IPC.accessList.add, OPERATOR, {
        gmail: PERSON,
        name: '',
        note: '',
        approve: true,
        length: 'unlimited',
        mode: 'simple',
      }),
    ).toEqual(refused);
    expect(await call(IPC.accessList.approve, OPERATOR, PERSON, 'unlimited', 'pro')).toEqual(refused);
    expect(await call(IPC.accessList.changeMode, OPERATOR, PERSON, 'pro')).toEqual(refused);
    for (const channel of [
      IPC.accessList.reject,
      IPC.accessList.revoke,
      IPC.accessList.regrant,
      IPC.accessList.changeLength,
    ])
      expect(await call(channel, OPERATOR, PERSON, 'unlimited'), channel).toEqual(refused);
    expect(await call(IPC.accessList.again, OPERATOR, [PERSON])).toEqual(refused);
    expect(await call(IPC.accessList.note, OPERATOR, PERSON, 'Placeholder note')).toEqual(refused);
    expect(await call(IPC.accessList.exportCsv, OPERATOR, [PERSON])).toEqual({
      ok: false,
      message: ACCESS_ERROR_TEXT['not-owner'],
    });
    expect(asked).toEqual([]);
  });

  it('refuse arguments of any other shape, from its own page too', async () => {
    const { asked, call } = setUp();
    expect(await call(IPC.accessList.add, PAGE, { gmail: PERSON })).toEqual(refused);
    expect(await call(IPC.accessList.add, PAGE, 'placeholder')).toEqual(refused);
    expect(await call(IPC.accessList.revoke, PAGE, { gmail: PERSON })).toEqual(refused);
    expect(await call(IPC.accessList.revoke, PAGE, 'x'.repeat(400))).toEqual(refused);
    expect(await call(IPC.accessList.note, PAGE, PERSON, 42)).toEqual(refused);
    // Asked to sign in again: a list of Gmails, no longer than one call holds.
    for (const targets of [
      PERSON,
      [],
      [42],
      ['x'.repeat(400)],
      Array<string>(ACCESS_AGAIN_MOST + 1).fill(PERSON),
    ])
      expect(await call(IPC.accessList.again, PAGE, targets)).toEqual(refused);
    // Give access again asks what they may use (Session 55 review): a mode the list does not give, or none, is never
    // sent on.
    for (const way of ['Pro', 'admin', null, undefined])
      expect(await call(IPC.accessList.regrant, PAGE, PERSON, 'unlimited', way)).toEqual(refused);
    // A length the list does not give, or none at all, is never sent on.
    for (const length of [0, 731, 2.5, 'Unlimited', '30', null, undefined]) {
      expect(await call(IPC.accessList.approve, PAGE, PERSON, length, 'simple')).toEqual(refused);
      expect(await call(IPC.accessList.regrant, PAGE, PERSON, length, 'simple')).toEqual(refused);
      expect(await call(IPC.accessList.changeLength, PAGE, PERSON, length)).toEqual(refused);
      expect(
        await call(IPC.accessList.add, PAGE, {
          gmail: PERSON,
          name: '',
          note: '',
          approve: true,
          length,
          mode: 'simple',
        }),
      ).toEqual(refused);
    }
    // Nor a mode the list does not give, or none at all (Session 55).
    for (const mode of ['Pro', 'admin', 1, null, undefined]) {
      expect(await call(IPC.accessList.approve, PAGE, PERSON, 'unlimited', mode)).toEqual(refused);
      expect(await call(IPC.accessList.changeMode, PAGE, PERSON, mode)).toEqual(refused);
      expect(
        await call(IPC.accessList.add, PAGE, {
          gmail: PERSON,
          name: '',
          note: '',
          approve: true,
          length: 'unlimited',
          mode,
        }),
      ).toEqual(refused);
    }
    expect(await call(IPC.accessList.exportCsv, PAGE, PERSON)).toMatchObject({ ok: false });
    expect(asked).toEqual([]);
  });

  it('are every channel of the Access List', () => {
    setUp();
    expect([...handlers.keys()].sort()).toEqual(
      Object.values(IPC.accessList)
        .filter((c) => c !== IPC.accessList.changed)
        .sort(),
    );
  });
});
