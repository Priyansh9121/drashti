import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/letters/fonts.css';
import '../styles/app.css';
import '../styles/windows.css';
import { handShowFKeys31 } from '../operator/keys/handed-keys';
import { AccessListApp } from './AccessListApp';
import { installHeldPress } from '../ui/buttons/held-press';
import { WindowBoundary } from '../ui/dialogs/WindowBoundary';
import { reportRenderError } from '../ui/panels/render-errors';
import { refuseElsewhere } from '../ui/panels/edit-undo';

/*
 * View › Access List… (Session 54, E4): the owner's window onto the access list, on the owner's computer only
 * (src/main/access/access-list-window.ts). It asks the main process for everything: the list is the main
 * process's to ask, as the owner.
 */
installHeldPress(window);
handShowFKeys31(window);
refuseElsewhere();
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
const sendError = (report: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(report);
createRoot(root, {
  onUncaughtError: reportRenderError('Access List', 'uncaught', sendError),
  onCaughtError: reportRenderError('Access List', 'caught', sendError),
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload the Access List">
      <AccessListApp />
    </WindowBoundary>
  </StrictMode>,
);
