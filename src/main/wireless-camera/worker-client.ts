import { randomUUID } from 'node:crypto';
import type { CameraSignal, WirelessCameraView } from '../../shared/phones/wireless-camera';
import type { CameraInvitation } from './signaling-hub';
import type { CameraSecureServerOptions } from './secure-server';
import { spawnCameraWorker, type CameraWorkerProcess } from './worker-process';
import type {
  CameraKeptInput,
  CameraWorkerAnswer,
  CameraWorkerRequest,
  FromCameraWorker,
  ToCameraWorker,
} from './worker-protocol';

export interface CameraWorkerEvents {
  view(view: WirelessCameraView[]): void;
  signal(owner: string, sessionId: string, signal: CameraSignal): void;
  closed(owner: string, sessionId: string): void;
  trouble(error: string): void;
  failed(): void;
}
type Request = CameraWorkerRequest extends infer T
  ? T extends CameraWorkerRequest
    ? Omit<T, 'requestId'>
    : never
  : never;
const REQUEST_MS = 10_000;
const MAX_PENDING = 16;

/** Private Main/utility transport. The process owns HTTPS/hub work; Main owns the app's page permissions. */
export class CameraWorkerClient {
  private child: CameraWorkerProcess | null = null;
  private generation = 0;
  private readonly pending = new Map<
    string,
    {
      finish(answer: CameraWorkerAnswer): void;
      timer: ReturnType<typeof setTimeout>;
      allowed(): boolean;
    }
  >();

  constructor(
    private readonly events: CameraWorkerEvents,
    private readonly spawn: () => CameraWorkerProcess = spawnCameraWorker,
  ) {}

  async start(
    options: CameraSecureServerOptions,
    inputs: CameraKeptInput[],
    allowed: () => boolean,
  ): Promise<boolean> {
    if (this.child || !this.permitted(allowed)) return false;
    let child: CameraWorkerProcess;
    try {
      child = this.spawn();
    } catch {
      return false;
    }
    const generation = ++this.generation;
    this.child = child;
    const current = () => this.child === child && this.generation === generation;
    child.onMessage((message) => {
      if (current()) this.message(message);
    });
    child.onExit(() => {
      if (!current()) return;
      this.child = null;
      this.generation++;
      this.cancelPending();
      this.events.failed();
    });
    this.send({ type: 'restore', inputs });
    const answer = await this.ask({ type: 'start', options }, () => current() && allowed());
    return current() && answer.ok;
  }

  /** Revoke Main's callbacks/pending work synchronously, then close listeners before killing only this utility. */
  async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    this.generation++;
    this.cancelPending();
    if (!child) return;
    const requestId = randomUUID();
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          child.kill();
        } catch {
          /* A utility that has already exited owns no listener. */
        }
        resolve();
      };
      const timer = setTimeout(finish, REQUEST_MS);
      child.onMessage((message) => {
        if (message.type === 'reply' && message.requestId === requestId) finish();
      });
      child.onExit(finish);
      try {
        child.send({ type: 'stop', requestId });
      } catch {
        finish();
      }
    });
  }

  /** Quit cannot await a utility reply. Revoke callbacks first, then terminate its listener synchronously. */
  close(): void {
    const child = this.child;
    this.child = null;
    this.generation++;
    this.cancelPending();
    try {
      child?.kill();
    } catch {
      /* An already exited utility has no TLS listener. */
    }
  }

  restore(inputs: CameraKeptInput[]): void {
    this.send({ type: 'restore', inputs });
  }
  disconnect(cameraId: string): void {
    this.send({ type: 'disconnect', cameraId });
  }
  cancelInvitation(cameraId: string): void {
    this.send({ type: 'cancel-invitation', cameraId });
  }
  async invite(cameraId: string, allowed: () => boolean): Promise<CameraInvitation | null> {
    const answer = await this.ask({ type: 'invite', cameraId }, allowed);
    return answer.ok && 'invitation' in answer ? answer.invitation : null;
  }
  async attach(cameraId: string, owner: string, allowed: () => boolean): Promise<string | null> {
    const answer = await this.ask({ type: 'attach', cameraId, owner }, allowed);
    return answer.ok && 'sessionId' in answer ? answer.sessionId : null;
  }
  signal(owner: string, sessionId: string, wire: string): boolean {
    return this.send({ type: 'signal', owner, sessionId, wire });
  }
  playing(owner: string, sessionId: string, on: boolean): void {
    this.send({ type: 'playing', owner, sessionId, on });
  }
  release(owner: string, sessionId: string): void {
    this.send({ type: 'release', owner, sessionId });
  }
  ownerGone(owner: string): void {
    this.send({ type: 'owner-gone', owner });
  }

  private send(message: ToCameraWorker): boolean {
    if (!this.child) return false;
    try {
      this.child.send(message);
      return true;
    } catch {
      return false;
    }
  }

  private ask(request: Request, allowed: () => boolean): Promise<CameraWorkerAnswer> {
    if (!this.child || this.pending.size >= MAX_PENDING || !this.permitted(allowed))
      return Promise.resolve({ ok: false });
    const requestId = randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!this.pending.delete(requestId)) return;
        this.send({ type: 'cancel', requestId });
        resolve({ ok: false });
      }, REQUEST_MS);
      this.pending.set(requestId, { timer, finish: resolve, allowed });
      if (!this.send({ ...request, requestId })) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        resolve({ ok: false });
      }
    });
  }

  private cancelPending(): void {
    for (const task of this.pending.values()) {
      clearTimeout(task.timer);
      task.finish({ ok: false });
    }
    this.pending.clear();
  }

  private permitted(allowed: () => boolean): boolean {
    try {
      return allowed();
    } catch {
      return false;
    }
  }

  private message(message: FromCameraWorker): void {
    switch (message.type) {
      case 'reply': {
        const task = this.pending.get(message.requestId);
        if (!task) return;
        this.pending.delete(message.requestId);
        clearTimeout(task.timer);
        let allowed = false;
        try {
          allowed = task.allowed();
        } catch {
          /* A gone page owns no pending result. */
        }
        if (!allowed) this.send({ type: 'cancel', requestId: message.requestId });
        task.finish(allowed ? message.answer : { ok: false });
        return;
      }
      case 'view':
        this.events.view(message.view);
        return;
      case 'trouble':
        this.events.trouble(message.error);
        return;
      case 'signal':
        this.events.signal(message.owner, message.sessionId, message.signal);
        return;
      case 'closed':
        this.events.closed(message.owner, message.sessionId);
        return;
    }
  }
}
