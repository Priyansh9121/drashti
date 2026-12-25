import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/letters/fonts.css';
import '../styles/app.css';
import '../styles/windows.css';
import { tellShow31 } from '../motion/showpieces/show-asked';
import { LockApp } from './LockApp';
import { Opening, openingWords } from './Opening';
import { subscribe as followConsoleMotion30 } from '../ui/buttons/use-console-motion';
import { WindowBoundary } from '../ui/dialogs/WindowBoundary';
import { reportRenderError } from '../ui/panels/render-errors';

// Nothing is on any screen before Drashti opens: what may move only while nothing is live may move here.
tellShow31(
  () => false,
  () => undefined,
);
// From the start, as the operator window: a card with no button on it (Drashti opens) moves too.
followConsoleMotion30(() => undefined);
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
const doing = openingWords(window.location.search);
const sendError = (report: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(report);
createRoot(root, {
  onUncaughtError: reportRenderError('lock screen', 'uncaught', sendError),
  onCaughtError: reportRenderError('lock screen', 'caught', sendError),
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload the lock screen">
      {doing === undefined ? <LockApp /> : <Opening words={doing} />}
    </WindowBoundary>
  </StrictMode>,
);
