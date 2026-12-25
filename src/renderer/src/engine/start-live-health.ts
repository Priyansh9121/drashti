import type { DrashtiBridge } from '../../../shared/bridge/bridge';
import { nothingUp } from '../../../shared/engine/state';
import { useEngine } from './engine-store';
import { watchLiveHealth } from './watch-live-health';

let started = false;
/** Numeric diagnostics only for the operator and live output entrypoints. */
export function startLiveHealth(): void {
  if (started) return;
  started = true;
  const reporter = window.drashti.health as DrashtiBridge['health'] | undefined;
  if (reporter) {
    const stop = watchLiveHealth(
      (report) => {
        void reporter.report(report).catch(() => undefined);
      },
      () => {
        const state = useEngine.getState().state;
        return state !== null && !nothingUp(state.layers);
      },
    );
    window.addEventListener('pagehide', stop, { once: true });
  }
}
