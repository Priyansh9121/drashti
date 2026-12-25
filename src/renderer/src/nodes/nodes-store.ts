import { create } from 'zustand';
import type { NodesResult, NodesStatus, ScreenThumb } from '../../../shared/nodes/nodes';

/*
 * Output nodes, as the operator window sees them (Session 13): their state
 * for Screens, the screens dashboard and the status bar's warnings, and the
 * dashboard's thumbnails while it is open.
 */

interface NodesView {
  /** The screens dashboard is open. */
  dashboard: boolean;
  status: NodesStatus | null;
  /** The latest picture of each screen, by screen id (while the dashboard is open). */
  thumbs: Record<string, ScreenThumb>;
  error: string | null;
}

export const useNodes = create<NodesView>(() => ({
  dashboard: false,
  status: null,
  thumbs: {},
  error: null,
}));

export function openDashboard(): void {
  connectNodes();
  useNodes.setState({ dashboard: true, error: null });
}

export function closeDashboard(): void {
  useNodes.setState({ dashboard: false, thumbs: {} });
}

/** Forget these screens' last pictures (Session 51: switched off, a screen's display shows the desktop). */
export function forgetThumbs(screenIds: readonly string[]): void {
  const thumbs = useNodes.getState().thumbs;
  if (!screenIds.some((id) => id in thumbs)) return;
  const gone = new Set(screenIds);
  useNodes.setState({ thumbs: Object.fromEntries(Object.entries(thumbs).filter(([id]) => !gone.has(id))) });
}

let started = false;

export function connectNodes(): void {
  if (started) return;
  started = true;
  window.drashti.nodes.onChanged((status) => {
    useNodes.setState({ status });
  });
  window.drashti.nodes.onThumbs((list) => {
    const thumbs = { ...useNodes.getState().thumbs };
    for (const t of list) thumbs[t.screenId] = t;
    useNodes.setState({ thumbs });
  });
  void window.drashti.nodes.status().then((status) => {
    useNodes.setState({ status });
  });
}

/** Run a change; its answer becomes the status, or its refusal the error shown. */
export async function nodesAction(run: () => Promise<NodesResult>): Promise<boolean> {
  const r = await run();
  if (r.ok) useNodes.setState({ status: r.status, error: null });
  else useNodes.setState({ error: r.message });
  return r.ok;
}
