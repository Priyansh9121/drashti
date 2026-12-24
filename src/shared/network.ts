import type { ChatEvent, ChatInvite } from './chat';
import type { EngineMessage } from './engine/protocol';

/*
 * The local network (PLAN.md 5.2, Session 10): phones, tablets and browsers
 * on the mandir's Wi-Fi, once paired, run the show (Remote) or watch it as a
 * stage screen does (Stage). The network is off until the operator turns it on in Pro Mode, and anyone on
 * the network is a stranger until their device is paired: every request
 * that reads or does anything carries the device's token.
 *
 * The state feed (a full state, then revisioned patches, and the engine's
 * clock) is the same one output nodes will follow (Session 13).
 */

/**
 * 'chat' (alpha.23, shared/chat.ts): a phone that scanned the pairing dialog's "Chat" QR, in the chat and nothing
 * else. It is paired for the day only, kept with the chat (never in the library), so it is not one of DEVICE_KINDS,
 * the kinds the operator pairs one at a time under Phones and tablets.
 */
export type DeviceKind = 'remote' | 'stage' | 'chat';

export const DEVICE_KINDS = ['remote', 'stage'] as const satisfies readonly DeviceKind[];

export const DEVICE_KIND_LABEL: Record<DeviceKind, string> = {
  remote: 'Remote',
  stage: 'Stage',
  chat: 'Chat',
};

/** What each kind of device is for, as the operator reads it when pairing one. */
export const DEVICE_KIND_HELP: Record<DeviceKind, string> = {
  // alpha.23 (QA23-PHONE-1, the owner's "Only PPT and PDF"): shared/phone-rule.ts.
  remote:
    'Shows the Sabha flow, what is on the screens and the chat; in Pro Mode it also puts up a PowerPoint or a PDF from a playlist, moves through it with Next and Back and clears its slide. It never puts up or changes videos, pictures, sounds, timers or messages.',
  stage: 'Watches only: shows what a stage screen shows.',
  chat: 'Reads and writes the chat; nothing else. Paired for today only.',
};

/** The port Drashti listens on unless the operator chooses another. */
export const DEFAULT_NETWORK_PORT = 8740;
export const MIN_NETWORK_PORT = 1024;
export const MAX_NETWORK_PORT = 65535;

/** A pairing code works once, for this long. */
export const PAIRING_CODE_TTL_MS = 2 * 60 * 1000;
export const PAIRING_CODE_DIGITS = 6;

/** A device's name, as the operator gives it. */
export const DEVICE_NAME_MAX = 60;

/** A device as the operator window lists it (never its token). */
export interface DeviceInfo {
  id: string;
  name: string;
  kind: DeviceKind;
  /** ISO time it was paired. */
  pairedAt: string;
  /** ISO time it last asked for anything, or null. */
  lastSeenAt: string | null;
  /** It has the state feed open now. */
  connected: boolean;
}

/** A code being offered to pair a device, as the operator window shows it. */
export interface PairingOffer {
  code: string;
  kind: DeviceKind;
  name: string;
  /** The address the QR code opens: the code is in its #fragment, which browsers never send. */
  url: string;
  expiresAt: number;
}

export interface NetworkStatus {
  /** The operator turned it on (it stays on over a restart). */
  on: boolean;
  state: 'off' | 'starting' | 'listening' | 'failed';
  port: number;
  /** Why it is not listening, in words (the port is taken...). */
  message: string | null;
  /** Addresses a phone on the same network can open, numbers first. */
  addresses: string[];
  /** This computer's name on the local network (name.local), when it has one. */
  localName: string | null;
  /** Devices with the state feed open now. */
  connected: number;
  devices: DeviceInfo[];
  pairing: PairingOffer | null;
  /** The pairing dialog's "Chat" QR while it is shown (alpha.23, shared/chat.ts), or null. */
  chatInvite?: ChatInvite | null;
  /** The secure address for Remote and Stage phones (alpha.28); left out where Drashti has none to offer. */
  secure?: SecureAddressView;
  /** Where this computer is on the network now (alpha.28, the owner's 11 Dec "says unreachable"). */
  here?: NetworkHere;
}

/**
 * Where this computer is on the network now, as Phones says it (alpha.28): it follows a move while Phones listens
 * (the home Wi-Fi to a phone's hotspot, say), so the codes on show and the secure address follow too.
 */
export interface NetworkHere {
  /** Its first address on its network now (IPv4), or null when it is on none. */
  address: string | null;
  /** It moved to another network a short while ago: phones paired at its old address scan the new code. */
  moved: boolean;
  /** Its address is one an iPhone's Personal Hotspot gives (172.20.10.x): phones must join that same hotspot. */
  hotspot: boolean;
}

/** What a phone's page says when it cannot reach Drashti at all (alpha.28, the owner's 11 Dec "says unreachable"). */
export const PHONE_UNREACHABLE =
  'Drashti cannot be reached. Join the same Wi-Fi as the computer, then scan its new code.';

/**
 * The secure address (alpha.28, src/main/network/phone-tls.ts): HTTPS and WSS on a port of its own (securePortFor), with a
 * certificate from Drashti's own authority, which each phone trusts once.
 *  - waiting: no certificate yet (made when a Remote or Stage device is first paired);
 *  - starting: opening; on: listening; failed: it could not listen (the port taken);
 *  - unavailable: no secure storage for the authority's key here, so Remote and Stage pair on the plain address.
 */
export interface SecureAddressView {
  state: 'waiting' | 'starting' | 'on' | 'failed' | 'unavailable';
  port: number;
  /** https://address:port while on, else null. */
  address: string | null;
  /** The trust guide on the plain address (http://address:port/secure) while on, else null. */
  trustUrl: string | null;
  /** The authority's name as a phone lists it ("Drashti phones 9C74"), while on. */
  authority: string | null;
  /** The first half of its SHA-256 fingerprint, as a phone shows it ("3F 9A …"), while on. */
  fingerprint: string | null;
  message: string | null;
}

/**
 * The secure address's port: the one after Drashti's (before it, at the last ports there are), never the one this
 * computer's nodes use (`nodes`): theirs is 8741 too, and until alpha.31 whichever started second did not listen.
 */
export const securePortFor = (port: number, nodes: number | null = null): number =>
  [port + 1, port + 2, port - 1, port - 2].find((p) => p <= MAX_NETWORK_PORT && p !== nodes) ?? port;

/** The secure address did not open (or did not answer): what Phones says. */
export const SECURE_COULD_NOT =
  'Drashti could not open its secure address for phones. The plain address still works.';

/** How long a Remote or Stage pairing waits for the secure address to open before it pairs on the plain one. */
export const SECURE_WAIT_MS = 5000;

export type NetworkResult = { ok: true; status: NetworkStatus } | { ok: false; message: string };

// ---- the WebSocket feed ---------------------------------------------------------------

/** The feed's path; HTTP requests are under /api/v1 too. */
export const FEED_PATH = '/api/v1/feed';

/**
 * The lower thirds the bundled web renderer understands, said in hello. alpha.29's knows its 200 templates' styles
 * and animations. alpha.18 to alpha.28 pages say ALPHA18_PHONE_LOWER_THIRD_MOTIONS (they know alpha.18's moving
 * backgrounds, not the templates); alpha.17 pages say nothing. Each older page is sent what it can draw
 * (main/network/phone-lower-third-motion.ts).
 */
export const PHONE_LOWER_THIRD_MOTIONS = 'alpha.29';
/** What alpha.18 to alpha.28 pages say in hello. */
export const ALPHA18_PHONE_LOWER_THIRD_MOTIONS = 'alpha.18';

/** What a device sends on the feed. The first message must be `hello`, within a few seconds. */
export type FromDevice =
  | {
      type: 'hello';
      token: string;
      lowerThirdMotions?: typeof PHONE_LOWER_THIRD_MOTIONS | typeof ALPHA18_PHONE_LOWER_THIRD_MOTIONS;
      /** This page follows the chat (alpha.23): it hears each chat event. A chat phone's always does. */
      chat?: true;
    }
  /** Clock sync: the device's time when it asked. */
  | { type: 'clock'; t0: number }
  /** The device's copy fell behind (a revision went missing): send the whole state again. */
  | { type: 'resync' };

/**
 * Hints that lists a device shows have changed and should be read again; since Session 54 the lower thirds, the
 * audio playlists, and the keys the operator window answers (D5: the single-letter keys turned off or on), and
 * 'files', a phone's added files (D4).
 */
export type NetworkChange =
  | 'playlists'
  | 'presentations'
  | 'messages'
  | 'timers'
  | 'screens'
  | 'shastra'
  | 'lowerThirds'
  | 'music'
  | 'keys'
  | 'files'
  /**
   * The phone as a full Drashti (Session 54): the screens' setup, Keep these screens? or a phone's ask to cover the
   * controls changed; a Remote that set them up reads them again (never a Stage device: its 'screens' says enough).
   */
  | 'setup'
  /**
   * The phone (Session 55, Part 9): Pro Mode or Simple Mode now, and Simple Mode's one playlist (a Remote reads the
   * hall again: it shows what Simple Mode allows and opens that playlist); the wallpapers; the quick bar's pins.
   */
  | 'mode'
  | 'wallpapers'
  | 'quickBar'
  /** Sabha flow (alpha.23): the operator chose, replaced or removed its PDF, or marked Now: a Remote reads it again. */
  | 'flow';

/** What the feed sends a device. */
export type ToDevice =
  | { type: 'welcome'; device: { name: string; kind: DeviceKind } }
  | { type: 'engine'; message: EngineMessage }
  /** The answer to a clock message: the device's t0, and the engine's clock when it was answered. */
  | { type: 'clock'; t0: number; server: number; clockSet?: number }
  /**
   * With 'presentations': the presentations that changed, when Drashti can name them (QA24-PHONE-C: a phone reads
   * again only those of its rows); left out, any may have changed.
   */
  | { type: 'changed'; what: NetworkChange; ids?: string[] }
  /** The chat (alpha.23): to the devices in it only (shared/chat.ts CHAT_DEVICE_KINDS), each as it happens. */
  | { type: 'chat'; event: ChatEvent }
  /** The connection is ending, and why (the device was revoked, the network turned off...). */
  | { type: 'bye'; reason: ByeReason };

export type ByeReason =
  | 'unauthorized'
  | 'revoked'
  | 'network-off'
  | 'too-slow'
  | 'not-allowed'
  | 'stopped'
  /** The chat (alpha.23): this device opened the chat in another page; this one stops following it. */
  | 'replaced'
  /** The chat (alpha.23): as many pages follow the chat alone as Drashti takes; the show's devices keep the rest. */
  | 'busy';

export const BYE_TEXT: Record<ByeReason, string> = {
  unauthorized: 'This device is not paired with Drashti (or its pairing was removed). Pair it again.',
  revoked: 'This device was removed in Drashti. Pair it again to use it.',
  'network-off': 'Drashti’s network was turned off.',
  'too-slow': 'The connection was too slow to keep up. Connecting again…',
  'not-allowed': 'This device cannot show the state.',
  // Session 54 (access by Gmail): Drashti stopped, or not let in yet. The device stays paired.
  stopped: 'Drashti has stopped on its computer: nothing works here until it is let in again.',
  replaced: 'The chat is open on this device in another page: this one has stopped following it.',
  busy: 'Many phones are following the chat: try again in a moment.',
};

/** How often a page, or a node, asks the time. */
export const CLOCK_EVERY_MS = 5000;
/**
 * Drashti answers each clock message at once: silent this long, a connection is dead though nobody said so (alpha.31: a
 * Wi-Fi that broke, a phone that slept).
 */
export const SILENT_MS = 12_000;
/**
 * A change of the show this far (ms) from the time this device takes it to be: a slow network, or one of the two clocks
 * set to another time (alpha.31), so it asks the time again at once and clockOffset says which.
 */
export const CLOCK_DOUBT_MS = 1000;

/** Two computers' clocks drift apart by less than this between a few round trips: more, and one was put right. */
const DRIFT_MS = 20;

/**
 * Clock sync: of several round trips (the oldest first), the shortest says the most. The
 * offset is what to add to this device's clock to get the engine's. One from before either
 * clock was put right (alpha.31) says what no longer holds: it cannot agree with those after it.
 */
export function clockOffset(samples: readonly { t0: number; t1: number; server: number }[]): number | null {
  let best: { rtt: number; offset: number } | null = null;
  let least = -Infinity;
  let most = Infinity;
  for (const s of [...samples].reverse()) {
    const rtt = s.t1 - s.t0;
    if (rtt < 0) continue;
    least = Math.max(least, s.server - s.t1);
    most = Math.min(most, s.server - s.t0);
    if (least > most + DRIFT_MS) break;
    if (!best || rtt < best.rtt) best = { rtt, offset: s.server - (s.t0 + s.t1) / 2 };
  }
  return best ? best.offset : null;
}
