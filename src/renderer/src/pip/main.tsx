import { startLiveHealth } from '../engine/start-live-health';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/letters/fonts.css';
import '../styles/app.css';
import '../styles/windows.css';
import { connectEngine, useEngine } from '../engine/engine-store';
import { tellShowUp31 } from '../engine/show-up';
import { followCapability } from '../render/warm-up/capability';
import { reportRenderError } from '../ui/panels/render-errors';
import { WindowBoundary } from '../ui/dialogs/WindowBoundary';
import { installHeldPress } from '../ui/buttons/held-press';
import { installWindowEscape } from '../ui/dialogs/window-escape';
import { handShowKeys31 } from '../operator/keys/handed-keys';
import { PipWindow } from './PipWindow';
import { byKeyboardFrom } from './pip-window';
import { connectPipWindow } from './pip-window-store';

/*
 * Picture in Picture's own window (alpha.28 P8): its page, pip.html, opened by the main process as a tool window of
 * its own kind (main/windows/operator-tool-windows.ts) from the operator window's top bar.
 */

installWindowEscape(window);
installHeldPress(window);
handShowKeys31(
  window,
  () => Boolean(useEngine.getState().state?.layers.pip),
  byKeyboardFrom(window.location.search),
  (listener) => window.drashti.tools.onByKeyboard(listener),
);
tellShowUp31();
// How much this computer can draw, read once it is idle: a slow one leaves this window's big movements out too.
followCapability();

const root = document.getElementById('root');
if (!root) throw new Error('Missing Picture in Picture window root');

/** The box coming on or off the screens, as this window's copy of the show says it. */
function followBox(listener: (up: boolean) => void): void {
  let was = Boolean(useEngine.getState().state?.layers.pip);
  useEngine.subscribe((view) => {
    const up = Boolean(view.state?.layers.pip);
    if (up !== was) listener(up);
    was = up;
  });
}

function PipPage() {
  useEffect(() => {
    connectEngine();
    connectPipWindow(followBox);
  }, []);
  return <PipWindow />;
}

const label = 'Picture in Picture window';
const report = (error: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(error);
createRoot(root, {
  onUncaughtError: reportRenderError(label, 'uncaught', report),
  onCaughtError: reportRenderError(label, 'caught', report),
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload this window">
      <PipPage />
    </WindowBoundary>
  </StrictMode>,
);

startLiveHealth();
