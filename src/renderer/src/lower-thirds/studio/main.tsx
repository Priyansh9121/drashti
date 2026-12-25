import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../render/letters/fonts.css';
import '../../styles/app.css';
import '../../styles/windows.css';
import { handShowFKeys31 } from '../../operator/keys/handed-keys';
import { tellShowUp31 } from '../../engine/show-up';
import { preloadFonts } from '../../render/letters/fonts';
import { preloadStudioFonts } from '../../render/letters/studio-fonts';
import { installHeldPress } from '../../ui/buttons/held-press';
import { reportRenderError } from '../../ui/panels/render-errors';
import { installFocusKeeper } from '../../ui/dialogs/focus-keeper';
import { WindowBoundary } from '../../ui/dialogs/WindowBoundary';
import { installCardTilt31 } from '../../motion/cards/card-tilt';
import { StudioApp } from './StudioApp';
import { followCapability } from '../../render/warm-up/capability';

/*
 * The Lower Thirds studio (Session 55, Part 16): a window of its own for making lower thirds, with a live preview
 * (src/main/lower-thirds/studio-window.ts). It asks the main process for everything: the library is the main
 * process's, and showing one on the screens goes through it too.
 */
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
// Its own fonts and the studio's at once (it shows them all), so the preview draws each font from its first frame.
void preloadFonts();
preloadStudioFonts();
// How much this computer can draw, read once it is idle: its previews' Max effects follow it (render/warm-up/capability.ts).
followCapability();
installFocusKeeper();
tellShowUp31();
installCardTilt31(document);
installHeldPress(window);
handShowFKeys31(window);
const sendError = (report: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(report);
createRoot(root, {
  onUncaughtError: reportRenderError('Lower Thirds studio', 'uncaught', sendError),
  onCaughtError: reportRenderError('Lower Thirds studio', 'caught', sendError),
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload the Lower Thirds studio">
      <StudioApp />
    </WindowBoundary>
  </StrictMode>,
);
