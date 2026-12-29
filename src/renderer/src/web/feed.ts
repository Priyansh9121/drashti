import { create } from 'zustand';
import type { ChatEvent } from '../../../shared/phones/chat';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { ENGINE_STATE_VERSION } from '../../../shared/engine/state';
import {
  BYE_TEXT,
  type ByeReason,
  CLOCK_DOUBT_MS,
  CLOCK_EVERY_MS,
  clockOffset,
  type DeviceKind,
  FEED_PATH,
  type FromDevice,
  type NetworkChange,
  PHONE_LOWER_THIRD_MOTIONS,
  SILENT_MS,
  type ToDevice,
} from '../../../shared/phones/network';
import { connectEngineSource } from '../engine/engine-store';
import { engineNow, setClockOffset } from '../render/timer/clock';
import { feedBack, feedLost } from './ask-again';
import { current, forgetPairing, paired } from './device';
import { shouldReload } from './new-version';
import { heardLetIn, heardStopped } from './stopped-store';

/*
 * The state feed, as a phone, tablet or browser follows it: the whole engine
 * state, then each change, over one WebSocket that says who this device is
 * first. It reconnects by itself (sooner when the phone wakes or its Wi-Fi
 * comes back), and keeps this device's clock in step with the engine's: the
 * shortest of several round trips says the most. After Drashti is updated to
 * a version whose state this page cannot read, the page loads itself again
 * (Session 53, new-version.ts).
 */

export type FeedState = 'connecting' | 'online' | 'offline';

interface FeedView {
  state: FeedState;
  /** Why it is not connected, in words. */
  reason: string | null;
  device: { name: string; kind: DeviceKind } | null;
  /** When it tries again (ms since the epoch), while offline. */
  retryAt: number | null;
}

export const useFeed = create<FeedView>(() => ({
  state: 'connecting',
  reason: null,
  device: null,
  retryAt: null,
}));

const WAITS_MS = [1000, 2000, 4000, 8000];
/*
 * A connection can die without a word (SILENT_MS), and the browser would call it open for minutes, the page "Connected"
 * over an old slide. So Drashti is to be heard also within this of opening, and of the page being shown again.
 */
const WELCOME_WITHIN_MS = 15_000;
const SHOWN_AGAIN_MS = 4000;

const changeListeners = new Set<(what: NetworkChange, ids?: readonly string[]) => void>();

/**
 * Lists this page shows changed in Drashti (playlists, templates...): read them again. With 'presentations', `ids`
 * names those that changed when Drashti can (QA24-PHONE-C); left out, any may have.
 */
export function onListsChanged(listener: (what: NetworkChange, ids?: readonly string[]) => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

const chatListeners = new Set<(event: ChatEvent) => void>();

/**
 * The chat's events, each as it happens (alpha.23, QA23-CHAT-1: a message, the people, the chat emptied): only a
 * device in the chat is told them (shared/phones/chat.ts). A page reads the whole chat again each time the feed is online.
 */
export function onChatEvent(listener: (event: ChatEvent) => void): () => void {
  chatListeners.add(listener);
  return () => chatListeners.delete(listener);
}

/** This page shows the chat: its hello says so, and Drashti sends it the chat's events (never to the stage display). */
let chatFollowed = false;

/** Follow the chat on this page's feed, from its next hello on (call it before startFeed, as the pages do). */
export function followChat(): void {
  chatFollowed = true;
}

/** Called each time the feed is (back) online, so a page can read its lists again. */
const onlineListeners = new Set<() => void>();
export function onOnline(listener: () => void): () => void {
  onlineListeners.add(listener);
  return () => onlineListeners.delete(listener);
}

let socket: WebSocket | null = null;
let engine: ((message: EngineMessage) => void) | null = null;
let attempt = 0;
let retry: ReturnType<typeof setTimeout> | null = null;
let clock: ReturnType<typeof setInterval> | null = null;
let silence: ReturnType<typeof setTimeout> | null = null;
let bye: ByeReason | null = null;
/** When the connection it has was begun. */
let begun = 0;
let samples: { t0: number; t1: number; server: number }[] = [];
/** The clock asked again out of turn, not answered yet. */
let asked = false;

function send(message: FromDevice): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

/** Drashti is to be heard within this, or the connection is dead: a new one. */
function hearWithin(ms: number): void {
  if (silence) clearTimeout(silence);
  silence = setTimeout(() => {
    silence = null;
    const dead = socket;
    // Put away, a page's timers run late: it asks as it is shown again.
    if (!dead || document.visibilityState === 'hidden') return;
    socket = null;
    if (clock) clearInterval(clock);
    clock = null;
    // Its onclose may come only minutes later (it waits for an answer): not waited for.
    dead.close();
    scheduleReconnect('Not connected to Drashti.');
  }, ms);
}

/** Pairing is gone (removed in Drashti, or never was): pair again. */
function unpaired(reason: ByeReason): void {
  forgetPairing();
  location.replace(`/pair?why=${reason}`);
}

function ping(): void {
  send({ type: 'clock', t0: Date.now() });
}

/** When this tab last loaded its page again for a new version (Session 53). */
const RELOADED_KEY = 'drashti.reloadedForVersion';
/** The same, where the browser keeps nothing for the tab: then at most once on this page load. */
let reloadedAt: number | null = null;

function lastReload(): number | null {
  try {
    const kept = sessionStorage.getItem(RELOADED_KEY);
    const at = kept === null ? NaN : Number(kept);
    return Number.isFinite(at) ? at : reloadedAt;
  } catch {
    return reloadedAt;
  }
}

/**
 * The feed's engine state is of a version this page's code cannot read: Drashti was updated while it was open
 * (Session 53). The page loads itself again, the new version's, at most once a minute (new-version.ts says why).
 */
function reloadForNewVersion(version: unknown): void {
  const now = Date.now();
  if (!shouldReload({ version, pairingKept: paired() !== null, now, last: lastReload() })) return;
  reloadedAt = now;
  try {
    sessionStorage.setItem(RELOADED_KEY, String(now));
  } catch {
    // Not kept: at most once on this page load.
  }
  location.reload();
}

function startClock(): void {
  samples = [];
  asked = false;
  for (let i = 0; i < 5; i++) setTimeout(ping, i * 150);
  if (clock) clearInterval(clock);
  clock = setInterval(ping, CLOCK_EVERY_MS);
}

function receive(message: ToDevice): void {
  switch (message.type) {
    case 'welcome':
      attempt = 0;
      heardLetIn();
      useFeed.setState({ state: 'online', reason: null, device: message.device, retryAt: null });
      startClock();
      feedBack();
      for (const l of onlineListeners) l();
      return;
    case 'engine':
      // One this page cannot read means Drashti was updated: its copy would stay the old picture for good.
      if (message.message.version !== ENGINE_STATE_VERSION) reloadForNewVersion(message.message.version);
      // This device's clock was set to another time: asked now, not in half a minute (CLOCK_DOUBT_MS). Drashti's own
      // moves nothing here: the show's time goes on (shared/engine/moments.ts, PageTime).
      if (
        !asked &&
        Math.abs(message.message.sentAt - (message.message.clockSet ?? 0) - engineNow()) >= CLOCK_DOUBT_MS
      ) {
        asked = true;
        ping();
      }
      engine?.(message.message);
      return;
    case 'clock': {
      asked = false;
      samples.push({ t0: message.t0, t1: Date.now(), server: message.server - (message.clockSet ?? 0) });
      if (samples.length > 8) samples.shift();
      const offset = clockOffset(samples);
      if (offset !== null) setClockOffset(offset);
      return;
    }
    case 'changed':
      for (const l of changeListeners) l(message.what, message.ids);
      return;
    case 'chat':
      for (const l of chatListeners) l(message.event);
      return;
    case 'bye':
      bye = message.reason;
      return;
  }
}

/** The longest wait before trying again (ms). */
const LONGEST_WAIT_MS = WAITS_MS[WAITS_MS.length - 1] ?? 8000;

/**
 * Replaced (alpha.23, the chat): this device opened the chat in another page, so Drashti ended this page's feed. It
 * tries again only when it is shown again, never on its own: two tabs would otherwise take the chat from each other
 * every second, for good (a22-review-chat I-M1).
 */
let waitingToBeShown = false;

function scheduleReconnect(reason: string, longest = false): void {
  const wait = longest
    ? LONGEST_WAIT_MS
    : (WAITS_MS[Math.min(attempt, WAITS_MS.length - 1)] ?? LONGEST_WAIT_MS);
  attempt++;
  feedLost();
  useFeed.setState({ state: 'offline', reason, retryAt: Date.now() + wait });
  if (retry) clearTimeout(retry);
  retry = setTimeout(open, wait);
}

function open(): void {
  retry = null;
  const device = current();
  if (!device) {
    unpaired('unauthorized');
    return;
  }
  bye = null;
  if (useFeed.getState().state !== 'online') useFeed.setState({ state: 'connecting', retryAt: null });
  // wss:// at the secure address (alpha.28), ws:// at the plain one: the page's own scheme, never a step down.
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${FEED_PATH}`);
  socket = ws;
  begun = Date.now();
  hearWithin(WELCOME_WITHIN_MS);
  ws.onopen = () => {
    const hello = {
      type: 'hello',
      token: device.token,
      lowerThirdMotions: PHONE_LOWER_THIRD_MOTIONS,
      ...(chatFollowed ? { chat: true as const } : {}),
    } satisfies FromDevice;
    ws.send(JSON.stringify(hello));
  };
  ws.onmessage = (event) => {
    if (socket !== ws) return;
    if (clock) hearWithin(SILENT_MS);
    try {
      receive(JSON.parse(String(event.data)) as ToDevice);
    } catch {
      // Not ours: ignored.
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    if (silence) clearTimeout(silence);
    if (clock) clearInterval(clock);
    clock = null;
    if (bye === 'revoked' || bye === 'unauthorized' || bye === 'not-allowed') {
      unpaired(bye);
      return;
    }
    if (bye === 'replaced') {
      waitingToBeShown = true;
      if (retry) clearTimeout(retry);
      retry = null;
      useFeed.setState({ state: 'offline', reason: BYE_TEXT.replaced, retryAt: null });
      return;
    }
    // Drashti stopped (Session 54): still paired, the page says so, and it tries again as for any loss.
    if (bye === 'stopped') heardStopped();
    scheduleReconnect(
      bye === 'network-off'
        ? 'Drashti’s network was turned off.'
        : bye === 'too-slow'
          ? 'The connection was too slow to keep up.'
          : bye === 'stopped'
            ? BYE_TEXT.stopped
            : bye === 'busy'
              ? BYE_TEXT.busy
              : 'Not connected to Drashti.',
      // As many pages follow the chat as Drashti takes: the longest wait, so the show's devices keep their seats.
      bye === 'busy',
    );
  };
}

/**
 * Try now (the phone woke up, or its Wi-Fi came back); a page replaced by another only once it is shown again. A
 * connection it still has may have died meanwhile: Drashti is asked, and is to answer at once.
 */
function reconnectNow(shown: boolean): void {
  if (socket) {
    ping();
    // One still being made (no clock yet) keeps what is left of the time a slow Wi-Fi takes: never a fresh start at each
    // look, nor for one begun before the Wi-Fi came back.
    const left = begun + WELCOME_WITHIN_MS - Date.now();
    hearWithin(
      clock || !shown ? SHOWN_AGAIN_MS : Math.min(WELCOME_WITHIN_MS, Math.max(SHOWN_AGAIN_MS, left)),
    );
    return;
  }
  if (waitingToBeShown && !shown) return;
  waitingToBeShown = false;
  if (retry) clearTimeout(retry);
  open();
}

let following = false;

/** Follow the feed: this page's copy of the engine state, and the engine's clock. Once per page. */
export function startFeed(): void {
  if (following) return;
  following = true;
  connectEngineSource({
    onMessage: (listener) => {
      engine = listener;
    },
    resync: () => {
      send({ type: 'resync' });
    },
  });
  open();
  window.addEventListener('online', () => {
    reconnectNow(false);
  });
  // This page's own document (each tab has its own).
  const page = document;
  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState === 'visible') reconnectNow(true);
  });
}
