import { installCollapseGlide30 } from '../ui/panels/collapse-glide';
import '../ui/panels/collapse-glide.css';
import '../ui/buttons/hit-areas';
import { installFocus31 } from '../motion/answers/focus';
import { installRubber31 } from '../motion/cards/rubber';
import { installHeldPress } from '../ui/buttons/held-press';
import { installScrollEdges30 } from '../ui/lists/scroll-edges';
import '../ui/lists/scroll-edges.css';
import { tellShowOn31 } from '../engine/show-on';
import { startLiveHealth } from '../engine/start-live-health';
import { type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/letters/fonts.css';
import '../styles/app.css';
// B · Depth (alpha.24, QA24-UI-4): this window's look while it follows the computer; this window alone loads it.
import '../styles/look-depth.css';
import '../styles/metal.css';
import '../styles/look.css';
import '../styles/buttons.css';
import '../styles/fields.css';
import '../styles/ticks.css';
import '../styles/icons.css';
import '../styles/shine.css';
import '../styles/calm.css';
import '../styles/glass-material.css';
import { App } from './App';
import { AccessGate } from '../access/AccessGate';
import '../opening/opening-start.css';
import { WindowBoundary } from '../ui/dialogs/WindowBoundary';
import { installFocusKeeper } from '../ui/dialogs/focus-keeper';
import { reportRenderError } from '../ui/panels/render-errors';
import { reportFitFailuresTo } from '../render/letters/shrink-to-fit';
import { installFitFailureTestIfAsked } from '../render/letters/fit-failure-test';
import { installUndoLineTestIfAsked } from '../library/undo/undo-line-test';
import { installPutBackTestIfAsked } from './keys/put-back-offer-test';
import { installRowPathTestIfAsked } from '../playlists/rows/row-path-test';
import { holdClock } from '../render/timer/clock';
import { OPERATOR_TRACKS, startMotionProbeIfAsked } from '../render/transition/big-moments/motion-probe';
import { connectSlowVideoNotice } from './notices/slow-video-notice';
import { watchMediaReady } from '../render/video/media-attempts';
import { installOperatorMotion } from '../motion/operator/operator-bindings';
import { followCapability, KEPT_WEBGL } from '../render/warm-up/capability';
import { connectAccess, useAccess } from '../access/access-store';
import { installCardTilt31 } from '../motion/cards/card-tilt';
import { installGroupLift31 } from '../motion/cards/group-lift';
import { subscribe as followConsoleMotion30 } from '../ui/buttons/use-console-motion';
import { readPersisted, writePersisted } from '../ui/panels/persist';
import { preloadFirstFonts } from './start/first-fonts';
import { connectMode } from './top-bar/mode-store';
import { connectSingleKeys } from './keys/single-keys-store';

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
// Before what draws a key aside to the pointer (ui/buttons/use-console-motion.ts): a tile that leans is not drawn aside too.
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
// How much this computer can draw, read once it is idle: its previews' Max effects follow it (render/warm-up/capability.ts).
// It asks anew each time, and the windows opened after it take its answer: an earlier run's may be another chip's.
writePersisted(KEPT_WEBGL, null);
followCapability();
const drawn = createRoot(root, {
  onUncaughtError: reportRenderError('operator window', 'uncaught', sendError),
  onCaughtError: caught,
});
const draw = (app: ReactNode) => {
  drawn.render(
    <StrictMode>
      <WindowBoundary reloadLabel="Reload the operator window">
        <AccessGate>{app}</AccessGate>
      </WindowBoundary>
    </StrictMode>,
  );
};
// Straight into Drashti; only where the owner's opening plays at this start (preload/opening-start.ts) under that.
const page = document.documentElement;
if (page.dataset['openingStart'] === undefined) draw(<App />);
else
  void import('../opening/openings').then(
    ({ OpeningAtStart }) => {
      draw(
        <OpeningAtStart>
          <App />
        </OpeningAtStart>,
      );
    },
    () => {
      delete page.dataset['openingStart'];
      draw(<App />);
    },
  );

// The window shows once this page's first picture is really on it (main/windows/operator-window.ts): told by Chromium's own
// first-contentful-paint, which comes when the graphics chip has put it up, however busy that is.
new PerformanceObserver((painted, watch) => {
  if (painted.getEntriesByName('first-contentful-paint').length === 0) return;
  watch.disconnect();
  void window.drashti.app.windowDrawn().catch(() => undefined);
}).observe({ type: 'paint', buffered: true });

startLiveHealth();
