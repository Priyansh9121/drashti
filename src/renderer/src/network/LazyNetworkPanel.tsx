import { lazy, Suspense } from 'react';

/*
 * The network panel (NetworkPanel.tsx) as a chunk of its own (sc-pstart, for the owner's older Intel Macs: the operator
 * window's start, tests/e2e/page-weight.spec.ts). The operator window asks for it once it has drawn and is idle
 * (operator/LazyDialogs.tsx), so it is there before it is first opened; opened sooner, it shows once it is there.
 */
export const loadNetworkPanel = () => import('./NetworkPanel');
const NetworkPanelNow = lazy(() => loadNetworkPanel().then((m) => ({ default: m.NetworkPanel })));

export function NetworkPanel() {
  return (
    <Suspense fallback={null}>
      <NetworkPanelNow />
    </Suspense>
  );
}
