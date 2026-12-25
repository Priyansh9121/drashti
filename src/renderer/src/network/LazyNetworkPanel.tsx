import { chunk31 } from '../ui/chunk';

/*
 * The network panel (NetworkPanel.tsx) as a chunk of its own (sc-pstart, for the owner's older Intel Macs: the operator
 * window's start, tests/e2e/start-and-quit/page-weight.spec.ts). The operator window asks for it once it has drawn and is idle
 * (operator/LazyDialogs.tsx), so it is there before it is first opened; opened sooner, it shows once it is there.
 */
export const networkPanel = chunk31(() => import('./NetworkPanel'));
export const NetworkPanel = networkPanel.part((m) => m.NetworkPanel);
