import { installPhoneViewport30 } from '../phone-viewport';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../render/letters/fonts.css';
import '../../styles/app.css';
import '../layout-phone.css';
import { ChatApp } from './ChatApp';
import { reportRenderError } from '../../ui/panels/render-errors';

const stopPhoneViewport30 = installPhoneViewport30(document);
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) stopPhoneViewport30();
});
if (import.meta.hot) import.meta.hot.dispose(stopPhoneViewport30);
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
// A page in a phone's browser: its errors go to that browser's console.
createRoot(root, {
  onUncaughtError: reportRenderError('chat page', 'uncaught'),
  onCaughtError: reportRenderError('chat page', 'caught'),
}).render(
  <StrictMode>
    <ChatApp />
  </StrictMode>,
);
