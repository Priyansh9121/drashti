import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHAT_INVITE_TTL_MS,
  CHAT_OPERATOR_ID,
  CHAT_PEOPLE_MAX,
  CHAT_REFUSAL,
  type ChatOperatorView,
} from '../../../shared/phones/chat';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../../shared/engine/state';
import { IPC, type InvokeChannel } from '../../../shared/bridge/ipc';
import { SIMPLE_MODE_REFUSAL } from '../../../shared/controls/mode';
import type { NetworkStatus } from '../../../shared/phones/network';
import type { DeviceOp, PairAnswer } from '../../../shared/phones/network-api';
import { PHONE_REFUSAL } from '../../../shared/phones/phone-rule';
import { ChatService } from '../../chat/chat-service';
import { ChatStore } from '../../chat/chat-store';
import { openDatabase } from '../../db/base/database';
import { DeviceRepo } from '../../db/show/devices';
import { PHONE_OPS_IN_SIMPLE_MODE, type SimplePhoneScope } from '../../modes/simple-mode-phones';
import type { NetworkWorker } from '../network-worker';
import {
  ADDRESS_LOOK_MS,
  NetworkService,
  type NetworkDeps,
  OP_CHANNEL,
  RESTART_MS,
} from '../network-service';
import { hashToken } from './tokens';
import type { FromNetworkWorker, ToNetworkWorker } from '../worker/protocol';

/*
 * The chat in the network's main-process side (alpha.23, QA23-CHAT-1): the Chat QR (each phone that scans it paired
 * by itself, for the day), the chat's requests through the existing checks, a person removed (cut off at once), the
 * chat's events to the network's process, and nothing of the chat in a log line. Placeholder names and words only.
 */

const PHONE = '192.168.1.20';
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0))
    rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function setup(
  options: {
    refused?: (channel: InvokeChannel) => boolean;
    letIn?: { now: boolean };
    simple?: boolean;
    /** The network's own clock, apart from the chat's (a test clock moves the chat's alone). */
    network?: { t: number };
    /** This computer's addresses, which a test moves. */
    here?: { addresses: string[] };
  } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-network-chat-'));
  dirs.push(dir);
  const db = openDatabase(':memory:');
  const devices = new DeviceRepo(db);
  const settings = new Map<string, unknown>();
  const sent: ToNetworkWorker[] = [];
  let toMain: ((m: FromNetworkWorker) => void) | null = null;
  let exited: ((code: number) => void) | null = null;
  const worker: NetworkWorker = {
    send: (m) => sent.push(m),
    onMessage: (l) => {
      toMain = l;
    },
    onExit: (l) => {
      exited = l;
    },
    kill: () => undefined,
  };
  /** The time, and how far the computer's clock was set in all. */
  const clock = { t: Date.UTC(2026, 10, 25, 10, 0), set: 0 };
  const logs: string[] = [];
  const statuses: NetworkStatus[] = [];
  let chatChanges = 0;
  /** What the operator's Chat section would read each time the network says that the chat changed. */
  const views: ChatOperatorView[] = [];
  const log = (_level: 'info' | 'warn', line: string) => {
    logs.push(line);
  };
  const store = new ChatStore({
    file: join(dir, 'chat', 'today.json'),
    now: () => clock.t,
    timeZone: 'UTC',
    later: () => undefined,
    log,
  });
  store.load();
  // eslint-disable-next-line prefer-const -- the chat and the network each need the other.
  let service: NetworkService;
  const chat = new ChatService({
    store,
    now: () => clock.t,
    toPhones: (event) => {
      service.chatEvent(event);
    },
    changed: () => {
      chatChanges++;
    },
    devicesChanged: () => {
      service.chatDevicesChanged();
    },
    log,
  });
  const state = initialEngineState();
  service = new NetworkService({
    devices,
    settings: { get: (k) => settings.get(k), set: (k, v) => settings.set(k, v) },
    spawn: () => worker,
    serverOptions: (port) => ({
      port,
      bind: '127.0.0.1',
      webDir: '',
      ffmpeg: null,
      previewDir: '',
      localName: null,
    }),
    localName: () => null,
    interfaceAddresses: () => options.here?.addresses ?? ['192.168.1.10'],
    engine: {
      dispatch: () => ({ ok: true, changed: true, rev: 1 }),
      snapshot: () => ({ kind: 'snapshot', version: ENGINE_STATE_VERSION, rev: 0, state, sentAt: 0 }),
      state: () => state,
    },
    reads: {} as NetworkDeps['reads'],
    mirror: {} as NetworkDeps['mirror'],
    playMusic: () => ({ ok: true as const }),
    chat,
    chatChanged: () => {
      chatChanges++;
      views.push(service.chatView());
    },
    refused: (channel) => options.refused?.(channel) ?? false,
    // Simple Mode on (a phone does only what its window does); the chat's requests never ask its playlist.
    ...(options.simple ? { simple: () => ({}) as SimplePhoneScope } : {}),
    changed: (s) => statuses.push(s),
    log,
    now: () => (options.network ? options.network.t : clock.t),
    ...(options.network ? { chatNow: () => clock.t } : {}),
    steady: () => clock.t - clock.set,
    ...(options.letIn ? { letIn: () => options.letIn?.now ?? false } : {}),
  });
  const listen = () => {
    service.setOn(true);
    toMain?.({ type: 'started', result: { ok: true, port: 8740 } });
  };
  const lastDevices = () => {
    const m = sent.filter((s) => s.type === 'devices').at(-1);
    return m?.type === 'devices' ? m.devices : [];
  };
  const ask = (deviceId: string, op: DeviceOp, args: unknown = {}) =>
    service.answer({ address: PHONE, deviceId, op, args });
  return {
    service,
    chat,
    devices,
    sent,
    clock,
    logs,
    statuses,
    listen,
    lastDevices,
    ask,
    chatChanges: () => chatChanges,
    views,
    fromWorker: (m: FromNetworkWorker) => toMain?.(m),
    workerStops: () => exited?.(1),
  };
}

/** The Chat QR shown, and a phone that scans it: its token and device. */
function scan(service: NetworkService, code: string, address = PHONE) {
  const paired = service.pair(code, address);
  if (!paired.ok) throw new Error(paired.message);
  return paired;
}

function invite(service: NetworkService): string {
  const shown = service.startChatInvite();
  if (!shown.ok || !shown.status.chatInvite) throw new Error('no Chat QR');
  return shown.status.chatInvite.code;
}

describe('the Chat QR', () => {
  it('ends when its 10 minutes have gone by though the computer’s clock was set back meanwhile (alpha.31)', () => {
    const { service, clock, listen } = setup();
    listen();
    const code = invite(service);
    clock.t -= 3_600_000;
    clock.set -= 3_600_000;
    expect(service.status().chatInvite?.expiresAt).toBe(clock.t + CHAT_INVITE_TTL_MS);
    clock.t += CHAT_INVITE_TTL_MS;
    expect(service.status().chatInvite).toBeNull();
    expect(service.pair(code, PHONE)).toMatchObject({ ok: false, status: 410 });
  });

  it('pairs each phone that scans it by itself, as a chat phone kept by its token’s hash only, for 10 minutes', () => {
    const { service, chat, clock, listen, lastDevices, devices } = setup();
    listen();
    const shown = service.startChatInvite();
    if (!shown.ok || !shown.status.chatInvite) throw new Error('no Chat QR');
    const { code, url, expiresAt } = shown.status.chatInvite;
    expect(code).toMatch(/^\d{6}$/u);
    // The chat's own page (a22-chat-phone's): a phone already paired keeps its pairing and joins with it.
    expect(url).toBe(`http://192.168.1.10:8740/chat#c=${code}`);
    expect(expiresAt).toBe(clock.t + CHAT_INVITE_TTL_MS);
    const one = scan(service, code);
    const two = scan(service, code, '192.168.1.21');
    expect(one.device).toMatchObject({ kind: 'chat', name: 'Chat 1' });
    expect(two.device).toMatchObject({ kind: 'chat', name: 'Chat 2' });
    expect(one.token).not.toBe(two.token);
    expect(chat.devices().map((d) => d.tokenHash)).toEqual([hashToken(one.token), hashToken(two.token)]);
    expect(JSON.stringify(chat.devices())).not.toContain(one.token);
    // Never in the library.
    expect(devices.list()).toEqual([]);
    // The network's process knows them at once.
    expect(
      lastDevices()
        .filter((d) => d.kind === 'chat')
        .map((d) => d.id),
    ).toEqual([one.device.id, two.device.id]);
    // Still shown; gone after its time.
    expect(service.status().chatInvite?.code).toBe(code);
    clock.t += CHAT_INVITE_TTL_MS + 1;
    expect(service.pair(code, PHONE)).toEqual({ ok: false, status: 410, message: CHAT_REFUSAL.ended });
    expect(service.status().chatInvite).toBeNull();
  });

  it('stops when the operator stops it, never after wrong codes (security NET-5); a pairing code still works beside it', () => {
    const { service } = setup();
    const code = invite(service);
    expect(service.endChatInvite()).toMatchObject({ ok: true });
    expect(service.status().chatInvite).toBeNull();
    expect(service.pair(code, PHONE)).toEqual({ ok: false, status: 410, message: CHAT_REFUSAL.ended });
    const again = invite(service);
    const pairing = service.startPairing('remote', 'Placeholder phone');
    if (!pairing.ok || !pairing.status.pairing) throw new Error('no code');
    expect(pairing.status.pairing.code).not.toBe(again);
    const remote = scan(service, pairing.status.pairing.code);
    expect(remote.device.kind).toBe('remote');
    const wrong = again === '000000' ? '111111' : '000000';
    for (let i = 0; i < 10; i++)
      expect(service.pair(wrong, `10.0.0.${String(i)}`)).toMatchObject({ ok: false });
    // Ten wrong codes leave the Chat QR shown (the lead's NET-5 ruling, alpha.27): a phone that scans it still joins.
    expect(service.status().chatInvite?.code).toBe(again);
    expect(scan(service, again, '10.0.0.99').device.kind).toBe('chat');
    expect(service.endChatInvite()).toMatchObject({ ok: true });
    expect(service.pair(again, PHONE)).toEqual({ ok: false, status: 410, message: CHAT_REFUSAL.ended });
  });

  it('takes at most CHAT_PEOPLE_MAX chat phones a day, and says so in plain words', () => {
    const { service, clock } = setup();
    const code = invite(service);
    // Each from its own phone, a second apart (the joins' own limits: round 1 of the review, M2).
    for (let i = 0; i < CHAT_PEOPLE_MAX; i++) {
      scan(service, code, `10.0.1.${String(i)}`);
      clock.t += 1000;
    }
    expect(service.pair(code, PHONE)).toEqual({ ok: false, status: 409, message: CHAT_REFUSAL.full });
  });

  it('is refused while Drashti is not let in', () => {
    const letIn = { now: true };
    const { service } = setup({ letIn });
    const code = invite(service);
    letIn.now = false;
    expect(service.pair(code, PHONE)).toMatchObject({ ok: false, status: 503 });
  });
});

describe('Remove all chat phones (O4 NET-10 C)', () => {
  it('unpairs every chat phone at once, told once; a Remote and the day’s messages stay', () => {
    const { service, devices, ask, listen, lastDevices, sent, logs, chatChanges } = setup();
    listen();
    const code = invite(service);
    const named = scan(service, code).device;
    const unnamed = scan(service, code, '10.0.6.2').device;
    ask(named.id, 'chat.name', { name: 'Person 1' });
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(remote, 'chat.name', { name: 'Person 3' });
    ask(remote, 'chat.send', { text: 'Placeholder words' });
    sent.length = 0;
    const changes = chatChanges();
    const removed = service.removeChatPhones();
    // Told once, the cut-off first (as one Remove's order): the network's process, then the people.
    const told = sent.flatMap((m) =>
      m.type === 'devices' ? ['devices'] : m.type === 'chat' ? [`chat:${m.event.kind}`] : [],
    );
    expect(told).toEqual(['devices', 'chat:people']);
    expect(chatChanges()).toBe(changes + 1);
    if (!removed.ok) throw new Error(removed.message);
    expect(removed.view.members.map((m) => m.id)).toEqual([remote]);
    for (const phone of [named, unnamed]) {
      expect(
        lastDevices().some((d) => d.id === phone.id),
        phone.name,
      ).toBe(false);
      expect(ask(phone.id, 'chat').status, phone.name).toBe(401);
    }
    expect(lastDevices().some((d) => d.id === remote)).toBe(true);
    expect(devices.get(remote)).not.toBeNull();
    expect(ask(remote, 'chat').status).toBe(200);
    expect(service.chatView().people.map((p) => p.id)).toEqual([CHAT_OPERATOR_ID, remote]);
    expect(service.chatView().messages.map((m) => m.text)).toEqual(['Placeholder words']);
    expect(logs).toContain('Chat: all chat phones were removed');
  });

  it('with no chat phone, changes nothing and tells no one', () => {
    const { service, devices, listen, sent, logs, chatChanges } = setup();
    listen();
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    sent.length = 0;
    const changes = chatChanges();
    expect(service.removeChatPhones()).toMatchObject({ ok: true, view: { members: [] } });
    expect(sent.filter((m) => m.type === 'devices' || m.type === 'chat')).toEqual([]);
    expect(chatChanges()).toBe(changes);
    expect(devices.get(remote)).not.toBeNull();
    expect(logs).not.toContain('Chat: all chat phones were removed');
  });

  it('gives the day’s places back: the Chat QR stays, and a phone that scans it again joins', () => {
    const { service, clock } = setup();
    const code = invite(service);
    for (let i = 0; i < CHAT_PEOPLE_MAX; i++) {
      scan(service, code, `10.0.1.${String(i)}`);
      clock.t += 1000;
    }
    expect(service.pair(code, PHONE)).toEqual({ ok: false, status: 409, message: CHAT_REFUSAL.full });
    expect(service.removeChatPhones()).toMatchObject({ ok: true });
    // The owner's words: "They’ll need to scan the Chat QR again to rejoin."
    expect(service.status().chatInvite?.code).toBe(code);
    clock.t += 1000;
    expect(scan(service, code, '10.0.1.0').device.kind).toBe('chat');
  });
});

describe('the chat’s requests', () => {
  it('a chat phone reads, gives its name and writes; nothing else', () => {
    const { service, ask } = setup();
    const phone = scan(service, invite(service)).device;
    expect(ask(phone.id, 'chat')).toMatchObject({
      status: 200,
      body: { ok: true, chat: { day: '2026-11-25', you: { id: phone.id, name: null } } },
    });
    expect(ask(phone.id, 'chat.name', { name: 'Person 1' })).toMatchObject({
      status: 200,
      body: { ok: true, chat: { you: { name: 'Person 1' } } },
    });
    expect(ask(phone.id, 'chat.send', { text: 'Placeholder' })).toMatchObject({
      status: 200,
      body: { ok: true, message: { from: { id: phone.id, name: 'Person 1' }, text: 'Placeholder' } },
    });
    for (const op of ['command', 'playlists'] as const)
      expect(ask(phone.id, op, { type: 'next' }).status, op).toBe(403);
  });

  it('a Remote is in it; a Stage device is not', () => {
    const { service, ask } = setup();
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    const stage = service.pairForCheck('stage', 'Placeholder tablet').id;
    expect(ask(remote, 'chat').status).toBe(200);
    expect(ask(stage, 'chat').status).toBe(403);
  });

  it('refuses in plain words what the chat’s rules refuse (sizes, rates, no name)', () => {
    const { service, ask } = setup();
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    expect(ask(remote, 'chat.send', { text: 'Placeholder' })).toEqual({
      status: 409,
      body: { ok: false, message: CHAT_REFUSAL.noName },
    });
    ask(remote, 'chat.name', { name: 'Person 1' });
    expect(ask(remote, 'chat.send', { text: 'x'.repeat(501) })).toEqual({
      status: 400,
      body: { ok: false, message: CHAT_REFUSAL.tooLong },
    });
  });

  it('works on a phone in Simple Mode whatever Simple Mode locks in the window (the owner: chat in the phone’s Simple Mode)', () => {
    for (const op of ['chat', 'chat.name', 'chat.send', 'chat.delete'] as const) {
      // Network-only: Simple Mode's window lock never stands between a phone and the chat.
      expect(OP_CHANNEL[op], op).toBeNull();
      expect(['reads', 'apart'], op).toContain(PHONE_OPS_IN_SIMPLE_MODE[op]);
    }
    const { service, ask } = setup({ refused: () => true, simple: true });
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    expect(ask(remote, 'chat').status).toBe(200);
    expect(ask(remote, 'chat.name', { name: 'Person 1' }).status).toBe(200);
    expect(ask(remote, 'chat.send', { text: 'Placeholder' }).status).toBe(200);
    // The show's requests are refused there, in the phone rule's Simple Mode words (alpha.23, QA23-PHONE-1: weighed
    // before Simple Mode's own table).
    expect(ask(remote, 'playlists')).toEqual({
      status: 403,
      body: { ok: false, message: PHONE_REFUSAL.simple },
    });
  });

  it('refuses every chat request while Drashti is not let in', () => {
    const letIn = { now: true };
    const { service, ask } = setup({ letIn });
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    letIn.now = false;
    expect(ask(remote, 'chat').status).toBe(503);
  });
});

describe('the chat’s events and a person removed', () => {
  it('hands each event to the network’s process while it listens', () => {
    const { service, ask, sent, listen } = setup();
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(remote, 'chat.name', { name: 'Person 1' });
    expect(sent.some((m) => m.type === 'chat')).toBe(false);
    listen();
    ask(remote, 'chat.send', { text: 'Placeholder' });
    const events = sent.flatMap((m) => (m.type === 'chat' ? [m.event] : []));
    expect(events).toMatchObject([{ kind: 'message', message: { text: 'Placeholder' } }]);
  });

  it('a phone deletes its own message for everyone (alpha.27): every phone told, the operator’s view without it; another’s is refused', () => {
    const { service, ask, sent, listen } = setup();
    listen();
    const phone = scan(service, invite(service)).device;
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(phone.id, 'chat.name', { name: 'Person 1' });
    ask(remote, 'chat.name', { name: 'Person 2' });
    const mine = ask(phone.id, 'chat.send', { text: 'Placeholder mine' }).body as { message: { id: string } };
    const theirs = ask(remote, 'chat.send', { text: 'Placeholder theirs' }).body as {
      message: { id: string };
    };
    sent.length = 0;
    expect(ask(phone.id, 'chat.delete', { id: theirs.message.id })).toEqual({
      status: 403,
      body: { ok: false, message: CHAT_REFUSAL.notYours },
    });
    expect(ask(phone.id, 'chat.delete', { id: mine.message.id })).toEqual({
      status: 200,
      body: { ok: true },
    });
    expect(sent.flatMap((m) => (m.type === 'chat' ? [m.event] : []))).toEqual([
      { kind: 'deleted', id: mine.message.id },
    ]);
    expect(service.chatView().messages.map((m) => m.id)).toEqual([theirs.message.id]);
    // Gone already: said so in plain words.
    expect(ask(phone.id, 'chat.delete', { id: mine.message.id })).toEqual({
      status: 404,
      body: { ok: false, message: CHAT_REFUSAL.noMessage },
    });
    // A phone that reads again is told which were deleted.
    expect(ask(remote, 'chat').body).toMatchObject({ chat: { deleted: [mine.message.id] } });
  });

  it('removes a chat phone at once: unpaired, the network’s process told, its requests refused', () => {
    const { service, ask, listen, lastDevices } = setup();
    listen();
    const phone = scan(service, invite(service)).device;
    ask(phone.id, 'chat.name', { name: 'Person 1' });
    expect(service.removeChatPerson(phone.id)).toMatchObject({ ok: true });
    expect(lastDevices().some((d) => d.id === phone.id)).toBe(false);
    expect(ask(phone.id, 'chat').status).toBe(401);
    expect(service.chatView().people.map((p) => p.id)).toEqual([CHAT_OPERATOR_ID]);
  });

  it('removes a Remote from the chat by unpairing it, in Pro Mode only', () => {
    const locked = { now: true };
    const { service, ask, devices } = setup({
      refused: (channel) => locked.now && channel === IPC.network.revokeDevice,
    });
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(remote, 'chat.name', { name: 'Person 1' });
    expect(service.removeChatPerson(remote)).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
    expect(devices.get(remote)).not.toBeNull();
    locked.now = false;
    expect(service.removeChatPerson(remote)).toMatchObject({ ok: true });
    expect(devices.get(remote)).toBeNull();
    expect(service.removeChatPerson(remote)).toEqual({ ok: false, message: CHAT_REFUSAL.gone });
  });

  it('a device removed under Phones and tablets leaves the chat too', () => {
    const { service, ask } = setup();
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(remote, 'chat.name', { name: 'Person 1' });
    service.revokeDevice(remote);
    expect(service.chatView().people.map((p) => p.id)).toEqual([CHAT_OPERATOR_ID]);
  });

  it('the day’s change unpairs the chat phones, and the network’s process hears of it', () => {
    const { service, chat, clock, listen, lastDevices } = setup();
    listen();
    const phone = scan(service, invite(service)).device;
    expect(lastDevices().some((d) => d.id === phone.id)).toBe(true);
    clock.t = Date.UTC(2026, 10, 26, 0, 1);
    chat.tick();
    expect(lastDevices().some((d) => d.id === phone.id)).toBe(false);
  });

  it('a chat phone unpaired (a new day, or removed) is cut off before the chat’s event goes out: it is never told to read again (CI run 45532541843)', () => {
    const { service, chat, clock, listen, sent } = setup();
    listen();
    const code = invite(service);
    const dayPhone = scan(service, code).device;
    const removed = scan(service, code, '10.0.6.2').device;
    const order = () =>
      sent.flatMap((m) =>
        m.type === 'devices'
          ? [
              `devices${m.devices.some((d) => d.id === dayPhone.id) ? '+day' : ''}${m.devices.some((d) => d.id === removed.id) ? '+removed' : ''}`,
            ]
          : m.type === 'chat'
            ? [`chat:${m.event.kind}`]
            : [],
      );
    chat.setName({ id: removed.id, kind: 'chat' }, { name: 'Person 2' });
    sent.length = 0;
    service.removeChatPerson(removed.id);
    expect(order()).toEqual(['devices+day', 'chat:people']);
    sent.length = 0;
    clock.t = Date.UTC(2026, 10, 26, 0, 1);
    chat.tick();
    expect(order()).toEqual(['devices', 'chat:cleared']);
  });

  it('the operator’s view: the people with their kinds and who is connected, the Chat QR, reachable', () => {
    const { service, ask, listen, fromWorker } = setup();
    expect(service.chatView()).toMatchObject({ reachable: false, invite: null, members: [] });
    listen();
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(remote, 'chat.name', { name: 'Person 1' });
    const code = invite(service);
    const phone = scan(service, code).device;
    ask(phone.id, 'chat.name', { name: 'Person 2' });
    fromWorker({ type: 'connected', deviceIds: [phone.id] });
    expect(service.chatView()).toMatchObject({
      reachable: true,
      invite: { code },
      members: [
        { id: remote, name: 'Person 1', kind: 'remote', connected: false },
        { id: phone.id, name: 'Person 2', kind: 'chat', connected: true },
      ],
    });
  });
});

describe('whether phones reach the chat, told to its open section as it changes (alpha.31)', () => {
  // The window reads the chat once and then hears of its changes. Phones turned on after that told it nothing, so
  // "Phones cannot reach the chat now." stayed until the next message.
  const started = { type: 'started', result: { ok: true, port: 8740 } } as const;

  it('Phones on, off and on again: each is told, and nothing of it goes to the phones', () => {
    const { service, sent, views, fromWorker } = setup();
    for (let round = 0; round < 2; round++) {
      service.setOn(true);
      expect(views.at(-1)?.reachable, 'starting').toBe(false);
      views.length = 0;
      fromWorker(started);
      expect(views.at(-1)?.reachable, 'listening').toBe(true);
      views.length = 0;
      service.setOn(false);
      expect(views.at(-1)?.reachable, 'off').toBe(false);
      fromWorker({ type: 'stopped' });
      views.length = 0;
    }
    expect(sent.filter((m) => m.type === 'chat')).toEqual([]);
  });

  it('a start that is refused, and the one that works after it', () => {
    const { service, views, fromWorker } = setup();
    service.setOn(true);
    views.length = 0;
    fromWorker({ type: 'started', result: { ok: false, message: 'Placeholder: the port is in use.' } });
    expect(views.map((v) => v.reachable)).toEqual([false]);
    service.setOn(true);
    views.length = 0;
    fromWorker(started);
    expect(views.map((v) => v.reachable)).toEqual([true]);
  });

  it('a network process that stops by itself, and the one started in its place', () => {
    vi.useFakeTimers();
    try {
      const { views, listen, fromWorker, workerStops } = setup();
      listen();
      views.length = 0;
      workerStops();
      expect(views.map((v) => v.reachable)).toEqual([false]);
      vi.advanceTimersByTime(RESTART_MS);
      fromWorker(started);
      expect(views.at(-1)?.reachable).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the port and this computer’s address: the Chat QR in the section follows both', () => {
    vi.useFakeTimers();
    try {
      const here = { addresses: ['192.168.1.10'] };
      const { service, views, listen } = setup({ here });
      const code = invite(service);
      views.length = 0;
      expect(service.setPort(8750)).toMatchObject({ ok: true });
      expect(views.at(-1)?.invite?.url).toBe(`http://192.168.1.10:8750/chat#c=${code}`);
      listen();
      views.length = 0;
      vi.advanceTimersByTime(ADDRESS_LOOK_MS);
      expect(views, 'the same address: nothing to tell').toEqual([]);
      here.addresses = ['172.20.10.2'];
      vi.advanceTimersByTime(ADDRESS_LOOK_MS);
      expect(views.map((v) => v.invite?.url)).toEqual([`http://172.20.10.2:8740/chat#c=${code}`]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('as Drashti quits the section is told nothing: it would read a library that is closed by then', async () => {
    const stoppedFirst = setup();
    stoppedFirst.listen();
    stoppedFirst.views.length = 0;
    stoppedFirst.service.quitting();
    stoppedFirst.workerStops();
    expect(stoppedFirst.views).toEqual([]);

    const closed = setup();
    closed.listen();
    closed.views.length = 0;
    const closing = closed.service.close();
    closed.fromWorker({ type: 'stopped' });
    await closing;
    closed.service.cancelQuitting();
    expect(closed.views).toEqual([]);
  });

  it('a quit that is called off: what changed meanwhile is told then', () => {
    const { service, views, fromWorker } = setup();
    service.setOn(true);
    views.length = 0;
    service.quitting();
    fromWorker(started);
    expect(views).toEqual([]);
    service.cancelQuitting();
    expect(views.map((v) => v.reachable)).toEqual([true]);
  });

  it('the window’s copy goes out half a second later: never once Drashti’s stops have run (index.ts)', () => {
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8').replace(/\s+/gu, ' ');
    expect(index).toContain(
      'setTimeout(() => { chatViewWaiting = false; if (stops.done) return; sendToOperator(IPC.chat.changed, net.chatView()); }, 500);',
    );
  });
});

describe('round 1 of the review (a22-review-chat)', () => {
  it('M2: one phone cannot pair a crowd: a third join from one address is refused, another address still joins', () => {
    const { service } = setup();
    const code = invite(service);
    scan(service, code, '10.0.2.1');
    scan(service, code, '10.0.2.1');
    expect(service.pair(code, '10.0.2.1')).toEqual({
      ok: false,
      status: 429,
      message: CHAT_REFUSAL.joinTooMany,
    });
    expect(service.pair(code, '10.0.2.2').ok).toBe(true);
  });

  it('M2: the Chat QR takes a few phones at once, then one a second, refused in plain words meanwhile', () => {
    const { service, clock } = setup();
    const code = invite(service);
    const joins = Array.from({ length: 11 }, (_, i) => service.pair(code, `10.0.3.${String(i)}`));
    expect(joins.filter((j) => j.ok)).toHaveLength(10);
    expect(joins.at(-1)).toEqual({ ok: false, status: 429, message: CHAT_REFUSAL.joinTooFast });
    clock.t += 1000;
    expect(service.pair(code, '10.0.3.99').ok).toBe(true);
  });

  it('M3: a chat phone that never gives a name is listed for the operator, and removing it cuts it off', () => {
    const { service, ask, listen, lastDevices } = setup();
    listen();
    const quiet = scan(service, invite(service)).device;
    expect(ask(quiet.id, 'chat').status).toBe(200);
    expect(service.chatView().members).toMatchObject([{ id: quiet.id, kind: 'chat', named: false }]);
    expect(service.removeChatPerson(quiet.id)).toMatchObject({ ok: true });
    expect(lastDevices().some((d) => d.id === quiet.id)).toBe(false);
    expect(ask(quiet.id, 'chat').status).toBe(401);
    expect(service.chatView().members).toEqual([]);
  });

  it('M4: a phone’s read passes what it has (after) to the chat', () => {
    const { service, ask } = setup();
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(remote, 'chat.name', { name: 'Person 1' });
    const sent = ask(remote, 'chat.send', { text: 'Placeholder' });
    const id = (sent.body as { message: { id: string } }).message.id;
    expect(ask(remote, 'chat', { after: id })).toMatchObject({
      status: 200,
      body: { chat: { messages: [], since: id } },
    });
  });

  it('S4: an ended Chat QR’s code says so, and never counts against the live Chat QR or a pairing code', () => {
    const { service } = setup();
    const old = invite(service);
    service.endChatInvite();
    const live = invite(service);
    const pairing = service.startPairing('remote', 'Placeholder phone');
    if (!pairing.ok || !pairing.status.pairing) throw new Error('no code');
    expect(old).not.toBe(live);
    for (let i = 0; i < 12; i++)
      expect(service.pair(old, `10.0.4.${String(i)}`)).toEqual({
        ok: false,
        status: 410,
        message: CHAT_REFUSAL.ended,
      });
    expect(service.pair(live, '10.0.4.50').ok).toBe(true);
    expect(service.pair(pairing.status.pairing.code, '10.0.4.51').ok).toBe(true);
  });

  it('S2: the operator’s section hears of connections only when someone in the chat comes or goes', () => {
    const { service, listen, fromWorker, chatChanges } = setup();
    listen();
    const stage = service.pairForCheck('stage', 'Placeholder tablet').id;
    const phone = scan(service, invite(service)).device;
    const before = chatChanges();
    fromWorker({ type: 'connected', deviceIds: [stage] });
    expect(chatChanges()).toBe(before);
    fromWorker({ type: 'connected', deviceIds: [stage, phone.id] });
    expect(chatChanges()).toBe(before + 1);
  });

  it('a chat phone’s first request after midnight is refused: unpaired at once, before any minute’s check', () => {
    const { service, ask, clock, listen, lastDevices } = setup();
    listen();
    const phone = scan(service, invite(service)).device;
    ask(phone.id, 'chat.name', { name: 'Person 1' });
    clock.t = Date.UTC(2026, 10, 26, 0, 0, 5);
    expect(ask(phone.id, 'chat').status).toBe(401);
    expect(lastDevices().some((d) => d.id === phone.id)).toBe(false);
  });
});

describe('the chat’s clock (round 5, T-S1: a test steps midnight and the 10 minutes)', () => {
  it('the Chat QR’s 10 minutes and its join limits follow the chat’s clock, not the network’s', () => {
    const network = { t: Date.UTC(2026, 10, 25, 10, 0) };
    const { service, clock } = setup({ network });
    const code = invite(service);
    expect(service.status().chatInvite?.expiresAt).toBe(clock.t + CHAT_INVITE_TTL_MS);
    const joins = Array.from({ length: 11 }, (_, i) => service.pair(code, `10.0.5.${String(i)}`));
    expect(joins.at(-1)).toMatchObject({ ok: false, status: 429 });
    // A second on the chat's clock lets one more join, the network's clock standing still.
    clock.t += 1000;
    expect(service.pair(code, '10.0.5.50').ok).toBe(true);
    // 9:59 on, still shown; 10:01 on, ended.
    clock.t += CHAT_INVITE_TTL_MS - 2000;
    expect(service.status().chatInvite?.code).toBe(code);
    clock.t += 2000;
    expect(service.status().chatInvite).toBeNull();
    expect(service.pair(code, '10.0.5.51')).toMatchObject({ ok: false, status: 410 });
  });
});

describe('the log', () => {
  it('never has a person’s name or a message’s words', () => {
    const { service, ask, listen, fromWorker, logs } = setup();
    listen();
    const phone = scan(service, invite(service)).device;
    const remote = service.pairForCheck('remote', 'Placeholder phone').id;
    ask(phone.id, 'chat.name', { name: 'Person Secretname' });
    ask(remote, 'chat.name', { name: 'Person Othersecret' });
    const sent = ask(phone.id, 'chat.send', { text: 'Placeholder secret words' }).body as {
      message: { id: string };
    };
    ask(remote, 'chat.send', { text: 'x'.repeat(600) });
    ask(remote, 'chat.send', { text: 'Placeholder secret too' });
    ask(phone.id, 'chat.delete', { id: sent.message.id });
    fromWorker({ type: 'connected', deviceIds: [phone.id, remote] });
    fromWorker({ type: 'connected', deviceIds: [] });
    service.removeChatPerson(phone.id);
    service.removeChatPerson(remote);
    expect(logs.length).toBeGreaterThan(0);
    for (const line of logs) {
      expect(line).not.toMatch(/secret/iu);
      expect(line).not.toContain('Person ');
    }
  });
});

describe('security NET-5 (alpha.27, X15): a wrong code counts against the offered pairing code only', () => {
  it('a loop of wrong codes never ends the Chat QR; the offered pairing code is still dropped after ten', () => {
    const { service } = setup();
    const code = invite(service);
    const offered = service.startPairing('remote', 'Placeholder phone');
    if (!offered.ok || !offered.status.pairing) throw new Error('no code');
    const pairing = offered.status.pairing.code;
    // Six digits that are neither code (made up).
    const wrong = ['000000', '111111', '222222'].find((c) => c !== code && c !== pairing) ?? '';
    for (let i = 0; i < 25; i++)
      expect(service.pair(wrong, `10.0.5.${String(i)}`)).toMatchObject({ ok: false, status: 403 });
    // The offered code went at its tenth wrong try, as before.
    expect(service.status().pairing).toBeNull();
    expect(service.pair(pairing, PHONE)).toMatchObject({ ok: false });
    // The Chat QR the hall was shown is still shown, and a phone that scans it still joins.
    expect(service.status().chatInvite?.code).toBe(code);
    expect(scan(service, code, '10.0.5.200').device.kind).toBe('chat');
  });
});

describe('a chat phone the network worker gave up on (pairsafe27 858-B)', () => {
  it('is undone, and the pairing code offered beside the Chat QR is not offered again: the phone used none', async () => {
    const { service, chat, sent, listen, fromWorker } = setup();
    listen();
    const code = invite(service);
    const offered = service.startPairing('remote', 'Placeholder phone');
    if (!offered.ok || !offered.status.pairing) throw new Error('no code');
    fromWorker({ type: 'ask', id: 81, question: { kind: 'pair', code, address: PHONE } });
    await vi.waitFor(() => {
      expect(sent.filter((m) => m.type === 'answer')).toHaveLength(1);
    });
    const answer = sent.find((m) => m.type === 'answer');
    const paired = answer?.type === 'answer' ? (answer.answer as PairAnswer) : null;
    if (!paired?.ok) throw new Error('not paired');
    expect(paired.device.kind).toBe('chat');
    expect(chat.device(paired.device.id), 'the chat phone, paired').not.toBeNull();
    // The operator takes the pairing code back before the worker's give-up arrives.
    service.cancelPairing();
    fromWorker({ type: 'gave-up', id: 81 });
    expect(chat.device(paired.device.id), 'the chat phone whose token nobody holds').toBeNull();
    expect(service.status().pairing, 'the code the operator took back stays taken back').toBeNull();
  });
});
