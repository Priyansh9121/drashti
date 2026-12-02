import type { DeviceKind } from '../../../shared/network';
import { PHONE_RELAY_OFF, RELAY_DEVICE_KINDS } from '../../../shared/phone-relay';
import type {
  PhoneRelayApi,
  PhoneRelayConfig,
  PhoneRelayOffer,
  PhoneRelayResult,
  PhoneRelayStatus,
} from '../../../shared/phone-relay';

export const PHONE_RELAY_POLL_MS = 1000;
export interface RelayUrgentBusy {
  off: boolean;
  cancel: boolean;
  forget: boolean;
}
export interface RelayControllerSnapshot {
  status: PhoneRelayStatus;
  config: PhoneRelayConfig | null;
  offer: PhoneRelayOffer | null;
  busy: boolean;
  pairingPending: boolean;
  urgentBusy: Readonly<RelayUrgentBusy>;
  error: string | null;
  privateGeneration: number;
}
export interface RelayControllerOptions {
  api: PhoneRelayApi;
  isPro: () => boolean;
  subscribeMode: (listener: () => void) => () => void;
  repeat?: (callback: () => void, milliseconds: number) => () => void;
}
const FAILED = 'The relay settings could not be changed. Try again.';

/** Dependency-injected, unmounted controller. No application IPC, endpoint or trusted runtime is supplied here. */
export class RelayCardController {
  private snapshot: Readonly<RelayControllerSnapshot> = Object.freeze({
    status: PHONE_RELAY_OFF,
    config: null,
    offer: null,
    busy: false,
    pairingPending: false,
    urgentBusy: Object.freeze({ off: false, cancel: false, forget: false }),
    error: null,
    privateGeneration: 0,
  });
  private listeners = new Set<() => void>();
  private active = false;
  private epoch = 0;
  private generation = 0;
  private statusGeneration = 0;
  private polling = false;
  private stopPoll: (() => void) | null = null;
  private stopMode: (() => void) | null = null;
  constructor(private readonly options: RelayControllerOptions) {}
  getSnapshot = (): Readonly<RelayControllerSnapshot> => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(delta: Partial<RelayControllerSnapshot>): void {
    this.snapshot = Object.freeze({ ...this.snapshot, ...delta });
    for (const listener of this.listeners) listener();
  }
  private clear(): void {
    this.generation++;
    this.publish({ config: null, offer: null, error: null, privateGeneration: this.generation });
  }
  private live(epoch: number): boolean {
    return this.active && epoch === this.epoch;
  }
  private current(epoch: number, generation: number): boolean {
    return this.live(epoch) && generation === this.generation && this.options.isPro();
  }
  start(): void {
    if (this.active) return;
    this.active = true;
    this.epoch++;
    this.polling = false;
    this.stopMode = this.options.subscribeMode(() => {
      this.clear();
      if (this.options.isPro()) void this.readConfig();
    });
    const repeat =
      this.options.repeat ??
      ((callback, milliseconds) => {
        const timer = setInterval(callback, milliseconds);
        return () => clearInterval(timer);
      });
    this.stopPoll = repeat(() => {
      void this.poll();
    }, PHONE_RELAY_POLL_MS);
    void this.poll();
    if (this.options.isPro()) void this.readConfig();
  }
  dispose(): void {
    if (!this.active) return;
    this.active = false;
    this.epoch++;
    this.clear();
    this.stopPoll?.();
    this.stopMode?.();
    this.stopPoll = null;
    this.stopMode = null;
    this.publish({
      busy: false,
      pairingPending: false,
      urgentBusy: Object.freeze({ off: false, cancel: false, forget: false }),
    });
  }
  private async readConfig(): Promise<void> {
    const epoch = this.epoch;
    const generation = this.generation;
    try {
      const reply = await this.options.api.readConfig();
      if (this.current(epoch, generation) && reply.ok)
        this.publish({ config: Object.freeze({ endpoint: reply.config.endpoint }) });
    } catch {
      /* Private failures never become rendered copy. */
    }
  }
  private async poll(): Promise<void> {
    if (
      !this.active ||
      this.polling ||
      this.snapshot.busy ||
      Object.values(this.snapshot.urgentBusy).some(Boolean)
    )
      return;
    this.polling = true;
    const epoch = this.epoch;
    const generation = this.statusGeneration;
    try {
      const reply = await this.options.api.read();
      if (this.live(epoch) && generation === this.statusGeneration && reply.ok) {
        if (!reply.status.on) this.clear();
        this.publish({ status: Object.freeze({ ...reply.status }) });
      }
    } catch {
      /* Safe status retains its last observation on a failed poll. */
    } finally {
      if (epoch === this.epoch) this.polling = false;
    }
  }
  private async mutate(
    action: () => Promise<PhoneRelayResult | { ok: true; offer: PhoneRelayOffer }>,
    urgent?: keyof RelayUrgentBusy,
    pairing = false,
  ): Promise<void> {
    if (!this.active || !this.options.isPro()) return;
    if (
      urgent
        ? this.snapshot.urgentBusy[urgent]
        : this.snapshot.busy || Object.values(this.snapshot.urgentBusy).some(Boolean)
    )
      return;
    const epoch = this.epoch;
    this.statusGeneration++;
    this.clear();
    const generation = this.generation;
    if (urgent) this.publish({ urgentBusy: Object.freeze({ ...this.snapshot.urgentBusy, [urgent]: true }) });
    else this.publish({ busy: true, pairingPending: pairing });
    try {
      const reply = await action();
      if (!this.current(epoch, generation)) return;
      if (!reply.ok) this.publish({ error: FAILED });
      else if ('offer' in reply) this.publish({ offer: Object.freeze({ ...reply.offer }) });
      else this.publish({ status: Object.freeze({ ...reply.status }) });
    } catch {
      if (this.current(epoch, generation)) this.publish({ error: FAILED });
    } finally {
      if (this.live(epoch)) {
        if (urgent)
          this.publish({ urgentBusy: Object.freeze({ ...this.snapshot.urgentBusy, [urgent]: false }) });
        else this.publish({ busy: false, pairingPending: false });
      }
    }
  }
  configure(endpoint: string): Promise<void> {
    return this.mutate(() => this.options.api.configure(endpoint));
  }
  setOn(on: boolean): Promise<void> {
    return this.mutate(() => this.options.api.setOn(on), on ? undefined : 'off');
  }
  startPairing(kind: DeviceKind, name?: string): Promise<void> {
    if (!RELAY_DEVICE_KINDS.some((value) => value === kind)) return Promise.resolve();
    return this.mutate(() => this.options.api.startPairing(kind, name), undefined, true);
  }
  cancelPairing(): Promise<void> {
    return this.mutate(() => this.options.api.cancelPairing(), 'cancel');
  }
  forget(): Promise<void> {
    return this.mutate(() => this.options.api.forget(), 'forget');
  }
}
