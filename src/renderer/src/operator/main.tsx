import '../ui/arrow-hover30.css';
import { installCollapseGlide30 } from '../ui/collapse-glide30';
import '../ui/collapse-glide30.css';
import '../ui/hit-areas30';
import { installFocus31 } from '../motion/focus31';
import { installRubber31 } from '../motion/rubber31';
import { installHeldPress } from '../ui/held-press';
import { installScrollEdges30 } from '../ui/scroll-edges30';
import '../ui/scroll-edges30.css';
import { tellShowOn31 } from '../engine/show-on31';
import { startLiveHealth } from '../engine/start-live-health';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/fonts.css';
import '../styles/app.css';
// B · Depth (alpha.24, QA24-UI-4): this window's look while it follows the computer; this window alone loads it.
import '../styles/look-depth.css';
// The colour combos' line under the top bar and one detail each (alpha.28, shared/appearance/combos.ts).
import '../styles/looks-combos.css';
import '../styles/metal31.css';
import '../styles/look31.css';
import '../styles/buttons31.css';
import '../styles/fields31.css';
import '../styles/ticks31.css';
import '../styles/icons31.css';
import '../styles/shine31.css';
import '../styles/calm31.css';
import { App } from './App';
import { AccessGate } from '../access/AccessGate';
import { OpeningAtStart } from '../opening/OpeningAtStart';
import { WindowBoundary } from '../ui/WindowBoundary';
import { installFocusKeeper } from '../ui/focus-keeper';
import { reportRenderError } from '../ui/render-errors';
import { reportFitFailuresTo } from '../render/shrink-to-fit';
import { installFitFailureTestIfAsked } from '../render/fit-failure-test';
import { installUndoLineTestIfAsked } from '../library/undo-line-test';
import { installPutBackTestIfAsked } from './put-back-offer-test';
import { installRowPathTestIfAsked } from '../playlists/row-path-test';
import { holdClock } from '../render/clock';
import { OPERATOR_TRACKS, startMotionProbeIfAsked } from '../render/motion-probe';
import { connectSlowVideoNotice } from './slow-video-notice';
import { watchMediaReady } from '../render/media-attempts';
import { installOperatorMotion } from '../motion/operator-bindings';
import { followCapability, KEPT_WEBGL } from '../render/capability';
import { connectAccess, useAccess } from '../access/access-store';
import { installCardTilt31 } from '../motion/card-tilt31';
import { installGroupLift31 } from '../motion/group-lift31';
import { subscribe as followConsoleMotion30 } from '../ui/use-console-motion30';
import { readPersisted, writePersisted } from '../ui/persist';
import { preloadFirstFonts } from './first-fonts';
import { connectMode } from './mode-store';
import { connectSingleKeys } from './single-keys-store';

// What the first draw waits for, asked for as soon as it can be (a31, the owner's older computers): whether this
// computer is let in; then, once it is, the two answers the App draws nothing without (each used to wait for the one
// before); and the fonts and the store it draws from. The first read of that store waits for the main process, holding
// the page (65 ms here): done while the page waits for that process anyway, the window's own reads then come at once.
const stopAsking = useAccess.subscribe(({ view }) => {
  if (view?.phase !== 'in' && view?.phase !== 'warning') return;
  stopAsking();
  connectMode();
  connectSingleKeys();
});
connectAccess();
preloadFirstFonts();
tellShowOn31();
// Before what draws a key aside to the pointer (ui/use-console-motion30.ts): a tile that leans is not drawn aside too.
installCardTilt31(document);
installGroupLift31(document);
followConsoleMotion30(() => undefined);
readPersisted('', null, (v): v is null => v === null);

const stopCollapseGlide30 = installCollapseGlide30(document);
window.addEventListener('pagehide', stopCollapseGlide30, { once: true });
if (import.meta.hot) import.meta.hot.dispose(stopCollapseGlide30);

const stopScrollEdges30 = installScrollEdges30(document);
window.addEventListener('pagehide', stopScrollEdges30, { once: true });
if (import.meta.hot) import.meta.hot.dispose(stopScrollEdges30);

installHeldPress(window);
const stopRubber31 = installRubber31(document);
const stopFocus31 = installFocus31(document);
for (const stop of [stopRubber31, stopFocus31]) {
  window.addEventListener('pagehide', stop, { once: true });
  if (import.meta.hot) import.meta.hot.dispose(stop);
}

// Verified file repairs also reach the page's still cache while its thumbnails are unmounted.
watchMediaReady();

// One paint-only owner; native commands/focus and the audience's Look keep their existing routes.
const stopOperatorMotion = installOperatorMotion(document);
window.addEventListener('pagehide', stopOperatorMotion, { once: true });
if (import.meta.hot) import.meta.hot.dispose(stopOperatorMotion);

// Tests only (main sends it only under a test switch): LIVE's clock held at one moment, so its picture can be compared
// with the screens' at held moments (Session 54, C review).
window.drashti.output.onTestClock(holdClock);
// Tests only (a test switch's, never an installed Drashti's): the motion probe's record of the opening (Session 57).
startMotionProbeIfAsked(OPERATOR_TRACKS);

// Where the keyboard goes when the control that has it goes away (alpha.24, lead 2's focus piece): the part of the
// window it was in, never the window's body. Listeners only: nothing is drawn or measured as the window opens.
installFocusKeeper();
// A 4K background this computer decodes in software losing frames: said once in the window's notices (s60-video4k3).
// Before the window draws, so LIVE's first video is watched too (a child's effects run before its parent's).
connectSlowVideoNotice();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
const sendError = (report: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(report);
const caught = reportRenderError('operator window', 'caught', sendError);
// A slide row's thumbnail that failed to take a text box's measure for its mark (Session 58, MS-2): logged as the
// window's render errors are, while the window draws on.
reportFitFailuresTo((error) => {
  caught(error, {});
});
installFitFailureTestIfAsked();
// Tests only (a test switch's, never an installed Drashti's): the Undo line's minute moved on by the test.
installUndoLineTestIfAsked();
installPutBackTestIfAsked();
// Tests only (a test switch's, never an installed Drashti's): slide rows drawn as today's or alpha.25's, to time both.
installRowPathTestIfAsked();
// How much this computer can draw, read once it is idle: its previews' Max effects follow it (render/capability.ts).
// It asks anew each time, and the windows opened after it take its answer: an earlier run's may be another chip's.
writePersisted(KEPT_WEBGL, null);
followCapability();
createRoot(root, {
  onUncaughtError: reportRenderError('operator window', 'uncaught', sendError),
  onCaughtError: caught,
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload the operator window">
      <AccessGate>
        {/* The opening as Drashti starts, in either mode, once let in. */}
        <OpeningAtStart>
          <App />
        </OpeningAtStart>
      </AccessGate>
    </WindowBoundary>
  </StrictMode>,
);

startLiveHealth();
