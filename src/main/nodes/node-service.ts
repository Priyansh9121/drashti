import type { NodeVideoCueReport } from '../../shared/nodes/nodes';
import { PAIRED_SEATS_NOTICE } from '../network/phones/paired-seats';
import { randomInt } from 'node:crypto';
import type { NodeReportAnswer } from '../../shared/help/report';
import { cutText } from '../../shared/words/text';
import { z } from 'zod';
import {
  controllerArea,
  controllerAreasSchema,
  controllerRequestSchema,
  type ControllerArea,
  type ControllerReply,
} from '../../shared/controls/controller-actions';
import type { EngineCommand } from '../../shared/engine/commands';
import type { DeviceAnswer } from '../../shared/phones/network-api';
import { type EngineMessage, type EngineSnapshotMessage, isClockWord } from '../../shared/engine/protocol';
import type { EngineState } from '../../shared/engine/state';
import type { Pointed } from '../../shared/playlists/point-ahead';
import type { EngineTransport } from '../../shared/engine/transport';
import {
  DEFAULT_NODE_PORT,
  type MediaWant,
  NODE_PAIRING_TTL_MS,
  type NodeCannotPlayReport,
  type NodeHealth,
  type NodeControllerContext,
  type NodeInfo,
  type NodeOutputStatus,
  type NodeScreen,
  type NodesResult,
  type NodesStatus,
  type ScreenThumb,
} from '../../shared/nodes/nodes';
import { nodeNameSchema } from '../../shared/nodes/nodes-schema';
import { idSchema } from '../../shared/slides/model-schema';
import type { NodeDisplays, ScreenConfig, ScreenStatus } from '../../shared/screens/screens';
import type { NodeRepo, NodeRow } from '../db/show/nodes';
import type { ScreenRepo } from '../db/show/screens';
import type { LinkWorker } from './link-worker';
import type { LinkOptions, LinkStats } from './link-server';
import type { FromLinkWorker } from './worker/protocol';
import { hashToken, newToken } from '../network/server/tokens';
import { START_AGAIN_MS, START_AGAIN_WORDS } from '../network/start-again';
import type { ClockStyle } from '../../shared/words/format';
import type { HallPicture } from '../../shared/stage/stage-layouts';
import { drawnGeometry, type ScreenGeometry } from '../../shared/screens/screen-geometry';

/*
 * Output nodes, as Main runs them (Session 13). It keeps the code on offer
 * for pairing, starts the node link worker while any node is paired or
 * being paired, hands it each engine message, tells each node which screens
 * it shows and which media to copy, and keeps each node's state (online
 * since when, its health, its pictures) for the screens dashboard. Every
 * change here is Pro Mode only (src/main/modes/simple-mode.ts). The log names
 * nodes, never a token or a code.
 */

export interface NodeServiceDeps {
  nodes: NodeRepo;
  /** How bookkeeping reaches the library: when it is free, never waiting (Session 15). Left out: at once. */
  write?: (key: string, run: () => void) => void;
  screens: ScreenRepo;
  settings: { get(name: string): unknown; set(name: string, value: unknown): void };
  /** The ports that are this computer's phones' (network-service.ts). Left out: none. */
  phonePorts?(): number[];
  /** What a node joining after the last pointed message should load. */
  pointed(): Pointed;
  spawn(): LinkWorker;
  /**
   * Main's certificate and id, made the first time a node is paired; or, when the kept one could
   * not be read (Session 23, ./identity.ts), why there is none.
   */
  identity():
    { cert: string; key: string; fingerprint: string; id: string; name: string } | { problem: string };
  /** Screens' choice: a new identity in place of one that could not be read. */
  newIdentity(): void;
  version: string;
  /** How Main writes the time (Sessions 31–36, I18N-8): its nodes' clocks show Main's. */
  clockStyle?(): ClockStyle;
  /**
   * Main's hall picture, as its own stage screens are told it (Session 51): a node with no audience screen of its
   * own draws it in a stage layout's audience picture box, said off with Main's Audience off.
   */
  hall?(): HallPicture | null;
  /** Whether a screen's picture is being adjusted in Main's Screens (x27): its grid, on a node's screen too. */
  adjusting?(screenId: string): boolean;
  /** Where nodes can reach Main: numbers, then its local name. */
  addresses(): string[];
  /** Listen on every interface, or on this computer only (tests). */
  bind: string;
  engine: {
    snapshot(): EngineSnapshotMessage;
    state(): EngineState;
    rev(): number;
    acceptsPress(rev: number, session: string, press: string): boolean;
    session: string;
  };
  /** What a node should copy, in order. */
  wanted(state: EngineState, everything: boolean): MediaWant[];
  /** The same in small portions, for what follows a change of the show (left out: as `wanted`). */
  wantedSoon?(state: EngineState, everything: boolean): Promise<MediaWant[]>;
  /** Main’s common show-action layer: current access and Simple Mode are checked there again. */
  runShowAction?(command: EngineCommand, who: string): DeviceAnswer;
  /** A media file for a node: where it is, its hash, size and extension. */
  mediaFile(mediaId: string): { path: string; sha256: string; bytes: number; ext: string } | null;
  /** A paired node's report (x49): Main keeps it and sends it on; its answer for the node. */
  nodeReport?(node: { id: string; name: string }, body: Uint8Array): Promise<NodeReportAnswer>;
  /** The stream is on air or recording: copies go slower. */
  onAir(): boolean;
  /** The nodes' state changed (the dashboard and the status bar). */
  changed(status: NodesStatus): void;
  /** Screens on nodes changed state (Screens shows them). */
  screensChanged(): void;
  thumbs(thumbs: ScreenThumb[]): void;
  /** A showing one of a node's screens could not play (Q60-44): the node, by its name, and its word. */
  cannotPlay?(node: { id: string; name: string }, report: NodeCannotPlayReport): void;
  videoCue?(nodeId: string, report: NodeVideoCueReport): void;
  /** How Main's own outputs draw, for the dashboard. */
  localOutputs(): NodeOutputStatus[];
  log(level: 'info' | 'warn', message: string): void;
  notice?(text: string): void;
  now(): number;
  /** Tests: listen on this port instead of the setting's. */
  portOverride?: number | null;
  /** Tests: copies at this rate (bytes a second), on air or not. */
  copyRateOverride?: number | null;
}

/** Where this computer's nodes were paired, when that is not DEFAULT_NODE_PORT. */
const PORT_SETTING = 'nodes.port';
/** Copies go at most this fast, and slower while Main is on air or recording. */
export const COPY_RATE = 30 * 1024 * 1024;
export const COPY_RATE_ON_AIR = 5 * 1024 * 1024;
/** How often nodes send pictures while the dashboard is open. */
export const THUMB_EVERY_MS = 3000;
/** Changes the windows hear of within this, together. */
const CHANGE_COALESCE_MS = 250;
/** A report is behind only when it misses what the show was this long ago. */
const REPORT_SLACK_MS = 1500;
/** Last-seen times are written now and then, never on every message. */
const SEEN_WRITE_MS = 5 * 60 * 1000;

const portSchema = z.number().int().min(1024).max(65535);

interface Live {
  online: boolean;
  since: string | null;
  address: string | null;
  version: string | null;
  health: NodeHealth | null;
  refused: string | null;
  /** Since when its reports have been behind the show (ms), or null while it keeps up. */
  behindSince: number | null;
}

/** A node screen's geometry (x27), as it draws it: a key's its fill's; nothing when nothing is set, as before. */
function geometryOf(screen: ScreenConfig, group: readonly ScreenConfig[]): { geometry?: ScreenGeometry } {
  const geometry = drawnGeometry(screen, group);
  return geometry === null ? {} : { geometry };
}

export class NodeService implements EngineTransport {
  private worker: LinkWorker | null = null;
  private state: NodesStatus['state'] = 'off';
  private message: string | null = null;
  /** Main's identity could not be read (Session 23): kept until a new one is made, nodes or not. */
  private identityProblem: string | null = null;
  private boundPort: number | null = null;
  private offer: { code: string; expiresAt: number } | null = null;
  private offerTimer: NodeJS.Timeout | null = null;
  private readonly live = new Map<string, Live>();
  /** Main's explicit shared-view choices, read once; never a new credential. */
  private readonly controllers = new Map<string, boolean>();
  private readonly controllerAreas = new Map<string, ControllerArea[]>();
  private readonly controllerReplies = new Map<
    string,
    Map<string, { request: string; answer: ControllerReply }>
  >();
  /**
   * Whether Main is let in (Session 54, access by Gmail), as the access service last said: told to every node at each
   * change and every 15 s, and to each node as it connects. Until then, and once Drashti has stopped: no.
   */
  private letIn = false;
  private readonly sentWanted = new Map<string, string>();
  private wantedTimer: NodeJS.Timeout | null = null;
  /** Counts the changes the lists follow: one that came while they were being read is followed next. */
  private wantedAsks = 0;
  /** Counts the lists sent at once: one read in portions meanwhile is older, and is dropped. */
  private wantedNow = 0;
  private watching = false;
  private seenWriter: NodeJS.Timeout | null = null;
  private seenSaves = 0;
  private readonly unsaved = new Map<
    string,
    { at: string; address: string | null; version: string | null }
  >();
  private onAirWas = false;
  private statsWaiters: ((stats: LinkStats) => void)[] = [];
  private stopping: Promise<void> | null = null;
  /** Closing for good (Drashti is quitting): the link is never started again. */
  private closing = false;
  /** The next start by itself (a second after a worker stopped, or START_AGAIN_MS), and how often the port was tried so. */
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private triedAgain = 0;
  private changeTimer: NodeJS.Timeout | null = null;
  /** Each node's displays as last kept (JSON), so a report that changes nothing writes nothing. */
  private readonly knownDisplays = new Map<string, string>();
  /** The engine's revisions over the last few seconds, and when each came. */
  private readonly revs: { at: number; rev: number }[] = [];

  constructor(private readonly deps: NodeServiceDeps) {}

  get port(): number {
    if (this.deps.portOverride) return this.deps.portOverride;
    const parsed = portSchema.safeParse(this.deps.settings.get(PORT_SETTING));
    return parsed.success ? parsed.data : DEFAULT_NODE_PORT;
  }

  /** The port nodes use here now: where they are paired, or where a first one is being paired; null: none. */
  get portInUse(): number | null {
    return this.deps.nodes.list().length > 0 ? this.port : this.boundPort;
  }

  /** The ports to try, in turn: paired nodes know theirs only; before the first is paired, any but the phones'. */
  private ports(): number[] {
    const { port } = this;
    if (this.deps.portOverride || this.deps.nodes.list().length > 0) return [port];
    const phones = this.deps.phonePorts?.() ?? [];
    return Array.from({ length: 10 }, (_, n) => port + n).filter((p) => p <= 65535 && !phones.includes(p));
  }

  /** At start: listen again if nodes are paired. */
  resume(): void {
    this.updateWorker();
  }

  private needed(): boolean {
    return (
      this.deps.nodes.list().length > 0 || (this.offer !== null && this.offer.expiresAt > this.deps.now())
    );
  }

  private updateWorker(): void {
    if (this.closing) return;
    if (this.needed()) this.startWorker();
    else void this.stopWorker();
  }

  // ---- the worker -------------------------------------------------------------------------

  /** `again`: by itself, its port not to be had before: until it is, Nodes goes on saying why. */
  private startWorker(again = false): void {
    if (this.worker) return;
    clearTimeout(this.restartTimer);
    if (!again) this.triedAgain = 0;
    const identity = this.deps.identity();
    if ('problem' in identity) {
      // No identity to give the link: nothing listens, and the operator is told (status).
      this.identityProblem = identity.problem;
      if (this.state !== 'failed' || this.message !== identity.problem) {
        this.state = 'failed';
        this.message = identity.problem;
        this.changed();
      }
      return;
    }
    if (!again) {
      this.state = 'starting';
      this.message = null;
    }
    const worker = this.deps.spawn();
    this.worker = worker;
    worker.onMessage((m) => {
      if (this.worker === worker) this.fromWorker(worker, m);
    });
    worker.onExit(() => {
      // Stopped on purpose, or Drashti is quitting: never started again.
      if (this.worker !== worker || this.closing) return;
      this.worker = null;
      this.boundPort = null;
      for (const l of this.live.values()) l.online = false;
      this.state = 'failed';
      this.message = 'The link to the nodes stopped unexpectedly; starting it again.';
      this.deps.log('warn', 'Nodes: the link worker stopped; starting it again');
      this.restartSoon(1000);
      this.changed();
    });
    // The nodes and the show first, so a node that reconnects the moment the link listens is known.
    this.pushNodes();
    worker.send({ type: 'engine', message: this.deps.engine.snapshot() });
    worker.send({ type: 'offer', offer: this.offer });
    for (const n of this.deps.nodes.list()) this.pushScreens(n.id);
    // The one before may have stopped by itself: this one has been told of no list.
    this.sentWanted.clear();
    this.pushWanted(true);
    const [port = this.port, ...orElse] = this.ports();
    const options: LinkOptions = {
      port,
      orElse,
      bind: this.deps.bind,
      cert: identity.cert,
      key: identity.key,
      fingerprint: identity.fingerprint,
      main: {
        id: identity.id,
        name: identity.name,
        version: this.deps.version,
        ...(this.deps.clockStyle ? { clock: this.deps.clockStyle() } : {}),
      },
      addresses: this.deps.addresses(),
      session: this.deps.engine.session,
      bytesPerSecond: this.copyRate(),
    };
    worker.send({ type: 'start', options });
    this.seenWriter ??= setInterval(() => {
      this.saveSeen();
    }, SEEN_WRITE_MS);
    this.changed();
  }

  private restartSoon(ms: number, again = false): void {
    this.restartTimer = setTimeout(() => {
      if (this.needed()) this.startWorker(again);
    }, ms);
  }

  private stopWorker(): Promise<void> {
    clearTimeout(this.restartTimer);
    const worker = this.worker;
    if (!worker) {
      // Why it does not listen is said no more: nothing needs it now.
      if (this.state === 'failed') {
        this.state = 'off';
        this.message = null;
        this.changed();
      }
      return this.stopping ?? Promise.resolve();
    }
    this.worker = null;
    this.saveSeen();
    this.stopping = new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        worker.kill();
        resolve();
      };
      const timer = setTimeout(done, 2000);
      worker.onMessage((m) => {
        if (m.type === 'stopped') done();
      });
      worker.send({ type: 'stop' });
    }).finally(() => {
      this.stopping = null;
    });
    this.state = 'off';
    // Trying a busy port again, it still said so.
    this.message = null;
    this.boundPort = null;
    for (const l of this.live.values()) l.online = false;
    this.changed();
    return this.stopping;
  }

  private fromWorker(worker: LinkWorker, m: FromLinkWorker): void {
    switch (m.type) {
      case 'started':
        if (m.result.ok) {
          this.state = 'listening';
          this.boundPort = m.result.port;
          this.message = null;
          this.triedAgain = 0;
          this.pushNodes();
          worker.send({ type: 'engine', message: this.deps.engine.snapshot() });
          this.deps.log('info', `Nodes: listening on port ${m.result.port}`);
        } else {
          const wait = START_AGAIN_MS[this.triedAgain++];
          this.state = 'failed';
          this.message =
            m.result.message + (wait === undefined ? ' Then start Drashti again.' : START_AGAIN_WORDS);
          this.deps.log('warn', `Nodes: could not listen (${m.result.message})`);
          this.worker = null;
          worker.kill();
          if (wait !== undefined) this.restartSoon(wait, true);
        }
        this.changed();
        return;
      case 'ask':
        // Not let in (Session 54): no node is paired and no file is copied.
        if (m.question.kind === 'paired') {
          const node = this.letIn ? this.paired(m.question.node) : null;
          worker.send({ type: 'answer', id: m.id, answer: node });
        } else if (m.question.kind === 'report') {
          // A paired node's report (x49, the owner's Q60-42, 2): Main keeps it and sends it on with its own access.
          const { id } = m;
          const { nodeId, body } = m.question;
          const node = this.deps.nodes.list().find((n) => n.id === nodeId);
          const taken =
            node && this.letIn ? this.deps.nodeReport?.({ id: node.id, name: node.name }, body) : undefined;
          void (taken ?? Promise.resolve(null))
            .catch(() => null)
            .then((answer) => {
              worker.send({ type: 'answer', id, answer });
            });
        } else {
          const file = this.letIn ? this.deps.mediaFile(m.question.mediaId) : null;
          worker.send({ type: 'answer', id: m.id, answer: file });
        }
        return;
      case 'online': {
        const l = this.liveOf(m.nodeId);
        const at = new Date(this.deps.now()).toISOString();
        if (!l.online) l.since = at;
        l.online = true;
        l.address = m.address;
        l.version = m.version;
        l.refused = null;
        this.unsaved.set(m.nodeId, { at, address: m.address, version: m.version });
        this.deps.log('info', `Nodes: ${this.label(m.nodeId)} connected`);
        this.pushController(m.nodeId);
        // Whether Main is let in, at once: a node shows only while it is (Session 54).
        worker.send({ type: 'to-node', nodeId: m.nodeId, message: { type: 'access', letIn: this.letIn } });
        worker.send({
          type: 'to-node',
          nodeId: m.nodeId,
          message: { type: 'pointed', ...this.deps.pointed() },
        });
        this.pushWanted(true);
        this.changed();
        this.deps.screensChanged();
        return;
      }
      case 'offline': {
        const l = this.liveOf(m.nodeId);
        if (l.online) {
          l.online = false;
          l.since = new Date(this.deps.now()).toISOString();
          this.unsaved.set(m.nodeId, { at: l.since, address: l.address, version: l.version });
          this.deps.log('warn', `Nodes: ${this.label(m.nodeId)} disconnected`);
          this.changed();
          this.deps.screensChanged();
        }
        return;
      }
      case 'controller-action':
        worker.send({
          type: 'to-node',
          nodeId: m.nodeId,
          message: { type: 'controller-answer', answer: this.controllerAction(m.nodeId, m.request) },
        });
        return;
      case 'health': {
        const l = this.liveOf(m.nodeId);
        const before = JSON.stringify(l.health?.outputs ?? null);
        l.health = m.health;
        // Caught up with the show as it was a moment ago (a report is on its way while the show goes on),
        // or behind it since when.
        if (m.health.rev >= this.revBefore(this.deps.now() - REPORT_SLACK_MS)) l.behindSince = null;
        else l.behindSince ??= this.deps.now();
        // The displays are kept in the library only when they change (never a write on every report).
        const displays = JSON.stringify(m.health.displays);
        let changedDisplays = false;
        if (this.knownDisplays.get(m.nodeId) !== displays) {
          this.knownDisplays.set(m.nodeId, displays);
          changedDisplays = this.deps.nodes.setDisplays(m.nodeId, m.health.displays);
        }
        if (changedDisplays || before !== JSON.stringify(m.health.outputs)) this.deps.screensChanged();
        this.changed();
        return;
      }
      case 'thumb':
        this.deps.thumbs([
          {
            screenId: m.screenId,
            nodeId: m.nodeId,
            url: `data:image/jpeg;base64,${m.jpeg}`,
            at: this.deps.now(),
          },
        ]);
        return;
      case 'video-cue':
        if (this.deps.nodes.get(m.nodeId)) this.deps.videoCue?.(m.nodeId, m.report);
        return;
      case 'cannot-play': {
        const node = this.deps.nodes.get(m.nodeId);
        if (node) this.deps.cannotPlay?.({ id: node.id, name: node.name }, m.report);
        return;
      }
      case 'refused':
        this.liveOf(m.nodeId).refused = m.version;
        this.changed();
        return;
      case 'offer-dropped':
        this.setOffer(null);
        return;
      case 'resync':
        worker.send({ type: 'engine', message: this.deps.engine.snapshot() });
        return;
      case 'stats': {
        const waiters = this.statsWaiters;
        this.statsWaiters = [];
        for (const w of waiters) w(m.stats);
        return;
      }
      case 'busy':
        this.deps.notice?.(PAIRED_SEATS_NOTICE);
        return;
      case 'log':
        if (m.level === 'warn') this.deps.log('warn', `Nodes: ${m.message}`);
        else this.deps.log('info', `Nodes: ${m.message}`);
        return;
      case 'stopped':
        return;
    }
  }

  /** The engine's revision as it was at this time. */
  private revBefore(at: number): number {
    let rev = -1;
    for (const r of this.revs) if (r.at <= at) rev = r.rev;
    return rev === -1 ? (this.revs[0]?.rev ?? this.deps.engine.rev()) - 1 : rev;
  }

  private liveOf(nodeId: string): Live {
    let l = this.live.get(nodeId);
    if (!l) {
      l = {
        online: false,
        since: null,
        address: null,
        version: null,
        health: null,
        refused: null,
        behindSince: null,
      };
      this.live.set(nodeId, l);
    }
    return l;
  }

  private label(nodeId: string): string {
    const n = this.deps.nodes.get(nodeId);
    return n ? `“${n.name}”` : 'a removed node';
  }

  private pushNodes(): void {
    this.worker?.send({
      type: 'nodes',
      nodes: this.deps.nodes.list().map((n) => ({ id: n.id, name: n.name, tokenHash: n.tokenHash })),
    });
  }

  /** The screens a node shows, as it needs them: a stage screen with Main's hall picture (Session 51). */
  nodeScreens(nodeId: string): NodeScreen[] {
    const groups = new Map(this.deps.screens.groups().map((g) => [g.id, g]));
    const hall = this.deps.hall?.() ?? null;
    return this.deps.screens.nodeScreens(nodeId).flatMap((s) => {
      const g = groups.get(s.groupId);
      return g && s.displayKey
        ? [
            {
              screenId: s.id,
              name: s.name,
              groupId: g.id,
              groupName: g.name,
              role: g.role,
              feed: s.feed,
              canvasWidth: s.canvasWidth,
              canvasHeight: s.canvasHeight,
              scaling: s.scaling,
              enabled: s.enabled,
              displayKey: s.displayKey,
              ...(g.role === 'stage' ? { hall } : {}),
              // Its picture's geometry (x27), a key's its fill's, left out when nothing is set (as before); the grid
              // while it is adjusted.
              ...geometryOf(s, g.screens),
              ...(this.deps.adjusting?.(s.id) === true ? { grid: true as const } : {}),
            },
          ]
        : [];
    });
  }

  private pushScreens(nodeId: string): void {
    this.worker?.send({ type: 'screens', nodeId, screens: this.nodeScreens(nodeId) });
    this.pushController(nodeId);
  }

  /** What Main's own outputs say changed (a font found missing, Sessions 31–36): the windows hear it a moment later. */
  localOutputsChanged(): void {
    this.changed();
  }

  /** Screens or groups changed: every node gets its screens again. */
  screensChanged(): void {
    for (const n of this.deps.nodes.list()) this.pushScreens(n.id);
  }

  /** Each node's media list, sent when it changed (now, or a moment after the show changes). */
  private pushWanted(now = false): void {
    if (!this.worker) return;
    if (!now) {
      this.wantedAsks += 1;
      this.wantedTimer ??= setTimeout(() => void this.pushWantedSoon(), 500);
      return;
    }
    this.wantedNow += 1;
    const state = this.deps.engine.state();
    for (const n of this.deps.nodes.list()) this.sendWanted(n.id, this.deps.wanted(state, n.everything));
  }

  /** Half a second after a change, in portions between which the show goes on; the timer is set again only after it. */
  private async pushWantedSoon(): Promise<void> {
    const { worker, wantedNow, wantedAsks } = this;
    // Sent whole meanwhile, and newer; or no longer linked.
    const over = () => this.closing || worker !== this.worker || wantedNow !== this.wantedNow;
    try {
      const state = this.deps.engine.state();
      for (const n of this.deps.nodes.list()) {
        const wanted = await (this.deps.wantedSoon ?? this.deps.wanted)(state, n.everything);
        if (over()) break;
        this.sendWanted(n.id, wanted);
      }
    } catch (error) {
      // The next change of the show or the library reads it again.
      if (!over()) this.deps.log('warn', `Nodes: what they copy could not be read: ${String(error)}`);
    } finally {
      this.wantedTimer = null;
    }
    if (!this.closing && wantedAsks !== this.wantedAsks) this.pushWanted();
  }

  private sendWanted(nodeId: string, wanted: MediaWant[]): void {
    const key = JSON.stringify(wanted);
    if (this.sentWanted.get(nodeId) === key) return;
    this.sentWanted.set(nodeId, key);
    this.worker?.send({ type: 'media', nodeId, wanted });
  }

  /** The library changed (media, playlists, presentations, props): each node's list again. */
  libraryChanged(): void {
    this.pushWanted();
  }

  // ---- engine messages ----------------------------------------------------------------------

  /** Whether a node is linked now. */
  get linked(): boolean {
    return [...this.live.values()].some((node) => node.online);
  }

  broadcast(message: EngineMessage): void {
    if (isClockWord(message)) {
      this.worker?.send({ type: 'engine', message });
      return;
    }
    const at = this.deps.now();
    this.revs.push({ at, rev: message.rev });
    while (this.revs.length > 2 && (this.revs[1]?.at ?? at) < at - 10_000) this.revs.shift();
    if (!this.worker) return;
    this.worker.send({ type: 'engine', message });
    this.pushWanted();
    const onAir = this.deps.onAir();
    if (onAir !== this.onAirWas) this.rateChanged();
  }

  /** The stream went on or off air: copies go slower or faster. */
  rateChanged(): void {
    this.onAirWas = this.deps.onAir();
    this.worker?.send({ type: 'rate', bytesPerSecond: this.copyRate() });
  }

  private copyRate(): number {
    return this.deps.copyRateOverride ?? (this.deps.onAir() ? COPY_RATE_ON_AIR : COPY_RATE);
  }

  // ---- pairing ------------------------------------------------------------------------------

  private setOffer(offer: { code: string; expiresAt: number } | null): void {
    this.offer = offer;
    if (this.offerTimer) clearTimeout(this.offerTimer);
    this.offerTimer = null;
    if (offer)
      this.offerTimer = setTimeout(
        () => {
          this.offerTimer = null;
          this.offer = null;
          this.worker?.send({ type: 'offer', offer: null });
          this.updateWorker();
          this.changed();
        },
        offer.expiresAt - this.deps.now() + 50,
      );
    this.worker?.send({ type: 'offer', offer });
    this.updateWorker();
    this.changed();
  }

  startPairing(): NodesResult {
    const identity = this.deps.identity();
    if ('problem' in identity) {
      // Screens shows the problem, with Make a new identity…, from now on, even with no node paired.
      this.identityProblem = identity.problem;
      this.changed();
      return { ok: false, message: identity.problem };
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    this.setOffer({ code, expiresAt: this.deps.now() + NODE_PAIRING_TTL_MS });
    this.deps.log('info', 'Nodes: offering a code to pair a node');
    return { ok: true, status: this.status() };
  }

  /** Screens' choice (Session 23): a new identity, then the link starts; each node must be paired again. */
  newIdentity(): NodesResult {
    const identity = this.deps.identity();
    if (!('problem' in identity))
      return { ok: false, message: 'This computer’s identity for its nodes is fine: nothing to replace.' };
    try {
      this.deps.newIdentity();
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    this.deps.log('info', 'Nodes: a new identity was made, as asked; each node must be paired again');
    this.identityProblem = null;
    this.state = 'off';
    this.message = null;
    this.updateWorker();
    this.changed();
    return { ok: true, status: this.status() };
  }

  cancelPairing(): NodesResult {
    this.setOffer(null);
    return { ok: true, status: this.status() };
  }

  private paired(node: { name: string; tokenHash: string; address: string; version: string }): {
    id: string;
    name: string;
  } | null {
    try {
      const names = new Set(this.deps.nodes.list().map((n) => n.name));
      let name = node.name;
      for (let n = 2; names.has(name); n++) name = `${node.name} ${n}`;
      if (this.boundPort !== null && this.boundPort !== this.port)
        this.deps.settings.set(PORT_SETTING, this.boundPort);
      const row = this.deps.nodes.add({ ...node, name });
      this.deps.log('info', `Nodes: paired “${row.name}” from ${node.address}`);
      this.offer = null;
      if (this.offerTimer) clearTimeout(this.offerTimer);
      this.offerTimer = null;
      const l = this.liveOf(row.id);
      l.address = node.address;
      l.version = node.version;
      this.pushNodes();
      this.pushScreens(row.id);
      this.sentWanted.delete(row.id);
      this.pushWanted(true);
      this.changed();
      this.deps.screensChanged();
      return { id: row.id, name: row.name };
    } catch (error) {
      this.deps.log('warn', `Nodes: could not keep a new node (${(error as Error).message})`);
      return null;
    }
  }

  // ---- what the operator does ----------------------------------------------------------------

  rename(rawId: unknown, rawName: unknown): NodesResult {
    const id = idSchema.safeParse(rawId);
    const name = nodeNameSchema.safeParse(rawName);
    if (!name.success) return { ok: false, message: 'A node’s name needs 1 to 60 characters.' };
    if (!id.success || !this.deps.nodes.rename(id.data, name.data))
      return { ok: false, message: 'That node is no longer paired.' };
    this.pushNodes();
    this.changed();
    this.deps.screensChanged();
    return { ok: true, status: this.status() };
  }

  /** Remove a node: its token stops working, its connection is cut at once, and its screens go. */
  remove(rawId: unknown): NodesResult {
    const id = idSchema.safeParse(rawId);
    if (!id.success) return { ok: false, message: 'That node is no longer paired.' };
    const label = this.label(id.data);
    if (!this.deps.nodes.remove(id.data)) return { ok: false, message: 'That node is no longer paired.' };
    this.live.delete(id.data);
    this.controllers.delete(id.data);
    this.controllerAreas.delete(id.data);
    this.controllerReplies.delete(id.data);
    this.sentWanted.delete(id.data);
    this.unsaved.delete(id.data);
    this.deps.log('info', `Nodes: removed ${label}`);
    this.pushNodes();
    this.updateWorker();
    this.changed();
    this.deps.screensChanged();
    return { ok: true, status: this.status() };
  }

  private controllerOn(nodeId: string): boolean {
    let on = this.controllers.get(nodeId);
    if (on === undefined) {
      on = this.deps.settings.get(`nodes.controller.${nodeId}`) === true;
      this.controllers.set(nodeId, on);
    }
    return on;
  }

  private pushController(nodeId: string): void {
    let context: NodeControllerContext | null = null;
    if (this.controllerOn(nodeId)) {
      const group = this.deps.screens.groups().find((g) => g.role === 'audience');
      const screen = group?.screens[0];
      context = {
        areas: this.areasOf(nodeId),
        groupId: group?.id ?? null,
        groupName: group?.name ?? 'Audience',
        canvasWidth: screen?.canvasWidth ?? 1920,
        canvasHeight: screen?.canvasHeight ?? 1080,
        scaling: screen?.scaling ?? 'fit',
      };
    }
    this.worker?.send({ type: 'to-node', nodeId, message: { type: 'controller', context } });
  }

  /** Main's operator window, Pro Mode only: a shared view, without granting show actions. */
  setController(rawId: unknown, rawOn: unknown): NodesResult {
    if (typeof rawOn !== 'boolean') return { ok: false, message: 'On or off?' };
    const id = idSchema.safeParse(rawId);
    if (!id.success || !this.deps.nodes.get(id.data))
      return { ok: false, message: 'That node is no longer paired.' };
    this.deps.settings.set(`nodes.controller.${id.data}`, rawOn);
    this.controllers.set(id.data, rawOn);
    if (!rawOn) {
      this.controllerAreas.set(id.data, []);
      this.deps.settings.set(`nodes.controller.areas.${id.data}`, []);
    }
    this.pushController(id.data);
    this.changed();
    this.deps.log('info', `Nodes: shared show view ${rawOn ? 'on' : 'off'} for ${this.label(id.data)}`);
    return { ok: true, status: this.status() };
  }

  private areasOf(nodeId: string): ControllerArea[] {
    let areas = this.controllerAreas.get(nodeId);
    if (!areas) {
      const parsed = controllerAreasSchema.safeParse(
        this.deps.settings.get(`nodes.controller.areas.${nodeId}`),
      );
      areas = parsed.success ? [...new Set(parsed.data)] : [];
      this.controllerAreas.set(nodeId, areas);
    }
    return areas;
  }

  hasControllerActions(): boolean {
    return [...this.controllerAreas].some(([id, areas]) => areas.length > 0 && this.controllerOn(id));
  }

  setControllerAreas(rawId: unknown, rawAreas: unknown): NodesResult {
    const id = idSchema.safeParse(rawId);
    const areas = controllerAreasSchema.safeParse(rawAreas);
    if (!id.success || !this.deps.nodes.get(id.data))
      return { ok: false, message: 'That node is no longer paired.' };
    if (!areas.success) return { ok: false, message: 'Choose show controls or media playback.' };
    if (!this.controllerOn(id.data)) return { ok: false, message: 'Turn on Shared show view first.' };
    const kept = [...new Set(areas.data)];
    this.deps.settings.set(`nodes.controller.areas.${id.data}`, kept);
    this.controllerAreas.set(id.data, kept);
    this.pushController(id.data);
    this.changed();
    this.deps.log('info', `Nodes: controller action areas changed for ${this.label(id.data)}`);
    return { ok: true, status: this.status() };
  }

  /** Synchronous and bounded: Main never waits for a controller or its reply. */
  controllerAction(nodeId: string, raw: unknown): ControllerReply {
    const parsed = controllerRequestSchema.safeParse(raw);
    const rawId = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>)['id'] : null;
    const id = typeof rawId === 'string' && rawId.length <= 80 ? rawId : '';
    const refused = (message: string): ControllerReply => ({
      id,
      status: 'refused',
      rev: this.deps.engine.rev(),
      message,
    });
    if (!parsed.success) return refused('That press is not offered here.');
    const request = parsed.data;
    const area = controllerArea(request.command);
    if (
      !this.deps.nodes.get(nodeId) ||
      !this.live.get(nodeId)?.online ||
      !this.controllerOn(nodeId) ||
      !area ||
      !this.areasOf(nodeId).includes(area)
    )
      return refused('Main has not allowed that action for this computer.');
    if (!this.letIn || !this.deps.runShowAction) return refused('Main is not accepting show actions.');
    let replies = this.controllerReplies.get(nodeId);
    if (!replies) {
      replies = new Map();
      this.controllerReplies.set(nodeId, replies);
    }
    const fingerprint = JSON.stringify(request);
    const previous = replies.get(id);
    if (previous)
      return previous.request === fingerprint
        ? previous.answer
        : refused('Use a new press after checking LIVE.');
    const remember = (answer: ControllerReply): ControllerReply => {
      replies.set(id, { request: fingerprint, answer });
      if (replies.size > 128) {
        const oldest = replies.keys().next().value;
        if (oldest !== undefined) replies.delete(oldest);
      }
      return answer;
    };
    if (!this.deps.engine.acceptsPress(request.rev, request.session, request.command.type))
      return remember({
        id,
        status: 'stale',
        rev: this.deps.engine.rev(),
        message: 'The show already moved. Check LIVE and press again.',
      });
    try {
      const result = this.deps.runShowAction(request.command, `Controller ${this.label(nodeId)}`);
      const body =
        typeof result.body === 'object' && result.body !== null
          ? (result.body as Record<string, unknown>)
          : {};
      if (result.status < 200 || result.status >= 300 || body['ok'] === false)
        return remember(
          refused(
            typeof body['message'] === 'string' ? cutText(body['message'], 300) : 'Main refused that press.',
          ),
        );
      return remember({
        id,
        status: 'accepted',
        rev: this.deps.engine.rev(),
        changed: body['changed'] === true,
        message: body['changed'] === true ? 'Applied on Main.' : 'No change on Main.',
      });
    } catch {
      this.deps.log('warn', 'Nodes: Main could not apply a controller press.');
      return remember(refused('Main could not apply that press. Check LIVE before pressing again.'));
    }
  }

  setEverything(rawId: unknown, rawOn: unknown): NodesResult {
    const id = idSchema.safeParse(rawId);
    if (typeof rawOn !== 'boolean') return { ok: false, message: 'On or off?' };
    if (!id.success || !this.deps.nodes.setEverything(id.data, rawOn))
      return { ok: false, message: 'That node is no longer paired.' };
    this.deps.log(
      'info',
      `Nodes: ${this.label(id.data)} copies ${rawOn ? 'everything' : 'the week’s media'}`,
    );
    this.pushWanted(true);
    this.changed();
    return { ok: true, status: this.status() };
  }

  /** Show a display's number and name on it (null: on every display of the node). */
  identify(nodeId: string, displayId: number | null): void {
    const health = this.live.get(nodeId)?.health;
    const display = health?.displays.find((d) => d.id === displayId);
    const index = display && health ? health.displays.indexOf(display) + 1 : 0;
    this.worker?.send({
      type: 'to-node',
      nodeId,
      message: {
        type: 'identify',
        displayId,
        label: display ? `${index}: ${display.label || `Display ${index}`}` : '',
      },
    });
  }

  /**
   * Main let in, or not (Session 54, access by Gmail): every node connected hears it now. A node shows only while it
   * hears a Main let in: told not, or hearing nothing of it for 2 minutes, its screens go black.
   */
  tellAccess(letIn: boolean): void {
    this.letIn = letIn;
    for (const [nodeId, l] of this.live)
      if (l.online) this.worker?.send({ type: 'to-node', nodeId, message: { type: 'access', letIn } });
  }

  /**
   * What the operator points at (C3, Session 58: Q57-26): every node connected makes it ready on its outputs, as Main's
   * outputs do.
   */
  tellPointed(pointed: Pointed): void {
    for (const [nodeId, l] of this.live)
      if (l.online) this.worker?.send({ type: 'to-node', nodeId, message: { type: 'pointed', ...pointed } });
  }

  reload(nodeId: string, screenId: string): NodesResult {
    if (!this.live.get(nodeId)?.online) return { ok: false, message: 'That node is not connected.' };
    this.worker?.send({ type: 'to-node', nodeId, message: { type: 'reload', screenId } });
    this.deps.log('info', `Nodes: reloading a screen on ${this.label(nodeId)}`);
    return { ok: true, status: this.status() };
  }

  /** Try again a node's screen its watchdog gave up on (Sessions 31–36): the node's own retryNow. */
  tryAgain(nodeId: string, screenId: string): NodesResult {
    if (!this.live.get(nodeId)?.online) return { ok: false, message: 'That node is not connected.' };
    this.worker?.send({ type: 'to-node', nodeId, message: { type: 'tryAgain', screenId } });
    this.deps.log('info', `Nodes: trying a stopped screen again on ${this.label(nodeId)}`);
    return { ok: true, status: this.status() };
  }

  /** The dashboard is open (or closed): nodes send pictures of their screens while it is. */
  watch(on: boolean): void {
    if (on === this.watching) return;
    this.watching = on;
    this.worker?.send({ type: 'thumbs', everyMs: on ? THUMB_EVERY_MS : null });
  }

  get watched(): boolean {
    return this.watching;
  }

  // ---- what the windows read ------------------------------------------------------------------

  private info(n: NodeRow): NodeInfo {
    const l = this.live.get(n.id);
    return {
      id: n.id,
      name: n.name,
      pairedAt: n.pairedAt,
      online: l?.online ?? false,
      since: l?.since ?? null,
      lastSeenAt: l?.online
        ? new Date(this.deps.now()).toISOString()
        : (this.unsaved.get(n.id)?.at ?? n.lastSeenAt),
      address: l?.address ?? n.address,
      health: l?.health ?? null,
      latencyMs: l?.health?.clock ? Math.round(l.health.clock.rttMs * 10) / 10 : null,
      versionRefused: l?.refused ?? null,
      everything: n.everything,
      controller: this.controllerOn(n.id),
      controllerAreas: this.areasOf(n.id),
      behindSince: l?.online && l.behindSince !== null ? new Date(l.behindSince).toISOString() : null,
    };
  }

  status(): NodesStatus {
    const known = this.worker || this.deps.nodes.list().length > 0 ? this.deps.identity() : null;
    const identity = known && !('problem' in known) ? known : null;
    return {
      state: this.state,
      port: this.boundPort ?? this.port,
      message: this.message,
      mainName: identity?.name ?? '',
      fingerprint: identity?.fingerprint ?? null,
      identityProblem: known && 'problem' in known ? known.problem : this.identityProblem,
      nodes: this.deps.nodes.list().map((n) => this.info(n)),
      main: { version: this.deps.version, outputs: this.deps.localOutputs() },
      pairing:
        this.offer && this.offer.expiresAt > this.deps.now()
          ? {
              code: this.offer.code,
              expiresAt: this.offer.expiresAt,
              addresses: this.deps.addresses(),
              port: this.boundPort ?? this.ports()[0] ?? this.port,
            }
          : null,
    };
  }

  /** Each node with the displays it last reported, for Screens. */
  displays(): NodeDisplays[] {
    return this.deps.nodes.list().map((n) => ({
      id: n.id,
      name: n.name,
      online: this.live.get(n.id)?.online ?? false,
      displays: this.live.get(n.id)?.health?.displays ?? n.displays,
      // It draws without a graphics chip, as its last health said (x27), for Adjust the picture….
      ...(this.live.get(n.id)?.health?.noGpu === true ? { noGpu: true as const } : {}),
    }));
  }

  /** How the screens on nodes stand, for Screens. */
  screenStatus(): ScreenStatus[] {
    return this.deps.screens.allScreens().flatMap((s): ScreenStatus[] => {
      if (s.nodeId === null) return [];
      if (!s.enabled) return [{ screenId: s.id, state: 'disabled', displayId: null }];
      const l = this.live.get(s.nodeId);
      if (!l?.online) return [{ screenId: s.id, state: 'node-offline', displayId: null }];
      const out = l.health?.outputs.find((o) => o.screenId === s.id);
      return [
        out
          ? {
              screenId: s.id,
              state: out.state,
              displayId: out.displayId,
              // Restarted again and again by the node's heartbeat (a23-heartbeat): Screens says so on Main too.
              ...(out.state === 'showing' && out.restarts !== undefined ? { restarts: out.restarts } : {}),
              // Held for the owner (QA23-HEARTBEAT-1, A): stopped, its page kept as it is.
              ...(out.state === 'stopped' && out.notAnswering === true
                ? { notAnswering: true as const }
                : {}),
            }
          : { screenId: s.id, state: 'missing-display', displayId: null },
      ];
    });
  }

  /**
   * The windows hear of it a moment later, once for everything in that
   * moment: with ten nodes reporting every two seconds, the operator window
   * would otherwise be told five times a second.
   */
  private changed(): void {
    // Quitting: nobody is told any more, and the status reads the library, which closes last (Session
    // 23: stopping the worker in close() set this timer again, and it read the closed library).
    if (this.closing) return;
    this.changeTimer ??= setTimeout(() => {
      this.changeTimer = null;
      this.deps.changed(this.status());
    }, CHANGE_COALESCE_MS);
  }

  private saveSeen(): void {
    if (this.unsaved.size === 0) return;
    const seen = new Map(this.unsaved);
    this.unsaved.clear();
    const write = this.deps.write ?? ((_key: string, run: () => void) => run());
    // Each batch on its own (a later one never replaces one still waiting).
    write(`nodes-seen:${String(++this.seenSaves)}`, () => {
      try {
        this.deps.nodes.touch(seen);
      } catch (error) {
        this.deps.log(
          'warn',
          `Nodes: could not keep when nodes were last seen (${(error as Error).message})`,
        );
      }
    });
  }

  /** The performance check: what the link has sent (and start counting again). */
  stats(reset: boolean): Promise<LinkStats | null> {
    const worker = this.worker;
    if (!worker) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.statsWaiters.push(resolve);
      worker.send({ type: 'stats', reset });
    });
  }

  /** The performance check: a paired node and its token, without the pairing dance. */
  pairForCheck(name: string): { id: string; token: string } {
    const token = newToken();
    const row = this.deps.nodes.add({
      name,
      tokenHash: hashToken(token),
      address: '127.0.0.1',
      version: this.deps.version,
    });
    this.pushNodes();
    this.updateWorker();
    return { id: row.id, token };
  }

  close(): Promise<void> {
    // Once (Session 17: at quit it could come again after the library had closed).
    if (this.closing) return this.stopping ?? Promise.resolve();
    this.closing = true;
    if (this.seenWriter) clearInterval(this.seenWriter);
    if (this.offerTimer) clearTimeout(this.offerTimer);
    if (this.wantedTimer) clearTimeout(this.wantedTimer);
    if (this.changeTimer) clearTimeout(this.changeTimer);
    this.saveSeen();
    return this.stopWorker();
  }
}
