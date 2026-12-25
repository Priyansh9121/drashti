import '../../ui/buttons/hit-areas';
import { installCollapseGlide30 } from '../../ui/panels/collapse-glide';
import '../../ui/panels/collapse-glide.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../render/letters/fonts.css';
import '../../styles/app.css';
import '../../styles/windows.css';
// The editor's own states in every look (alpha.28 UI pass, P3): hover, press, chosen and its handles.
import '../editor-looks.css';
import { tellShowUp31 } from '../../engine/show-up';
import { followCapability } from '../../render/warm-up/capability';
import { preloadFonts } from '../../render/letters/fonts';
import { preloadStudioFonts } from '../../render/letters/studio-fonts';
import { installHeldPress } from '../../ui/buttons/held-press';
import { reportRenderError } from '../../ui/panels/render-errors';
import { reportFitFailuresTo } from '../../render/letters/shrink-to-fit';
import { installFitFailureTestIfAsked } from '../../render/letters/fit-failure-test';
import { installFocusKeeper } from '../../ui/dialogs/focus-keeper';
import { WindowBoundary } from '../../ui/dialogs/WindowBoundary';
import { EditorWindow } from './EditorWindow';
import { installEditorToggleMotion } from '../../motion/operator/editor-toggle-bindings';

/*
 * The slide editor's own window (Session 55, Part 17a; src/main/library/slides/slide-editor-window.ts): a presentation's
 * slides edited while the show goes on in the operator window. It asks the main process for everything: the library
 * is the main process's, and a save comes back to the operator window as one change for its Undo.
 */
tellShowUp31();
installHeldPress(window);
// How much this computer can draw, read once it is idle: a slow one leaves this window's big movements out too.
followCapability();
installFocusKeeper();
const stopCollapseGlide30 = installCollapseGlide30(document);
window.addEventListener('pagehide', stopCollapseGlide30, { once: true });
if (import.meta.hot) import.meta.hot.dispose(stopCollapseGlide30);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
const disposeToggleMotion = installEditorToggleMotion(document);
window.addEventListener('pagehide', disposeToggleMotion, { once: true });
if (import.meta.hot) import.meta.hot.dispose(disposeToggleMotion);
// Drashti's own fonts and the studio's at once (the Words group offers them all), so slides draw in them at once.
void preloadFonts();
preloadStudioFonts();
const sendError = (report: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(report);
const caught = reportRenderError('slide editor', 'caught', sendError);
// The inspector or a slide's thumbnail failing to take a text box's measure (Session 58, MS-2): logged as the
// window's render errors are, while the editor draws on.
reportFitFailuresTo((error) => {
  caught(error, {});
});
installFitFailureTestIfAsked();
createRoot(root, {
  onUncaughtError: reportRenderError('slide editor', 'uncaught', sendError),
  onCaughtError: caught,
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload the slide editor">
      <EditorWindow />
    </WindowBoundary>
  </StrictMode>,
);
