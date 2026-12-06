import { connectQuickBar } from '../quick-bar/quick-bar-store';
import { reportRenderError } from '../ui/render-errors';
import { ManualDialog } from '../help/ManualDialog';
import { dismissWhatIsThis } from '../help/WhatIsThis';
import { connectKeyHints, toggleHelp, useHelp } from '../help/help-store';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../render/fonts.css';
import '../styles/app.css';
import { UndoBar } from '../library/UndoBar';
import { connectEngine } from '../engine/engine-store';
import { beforeModeChange, connectMode, useMode } from '../operator/mode-store';
import { MessagesPanel } from '../operator/MessagesPanel';
import { TimersPanel } from '../operator/TimersPanel';
import { setToolCommandSender, useNotice } from '../operator/actions';
import { OperateOnly } from '../simple/simple-features-store';
import { WindowBoundary } from '../ui/WindowBoundary';
import { isToolWindowKind } from '../../../shared/tool-windows';

setToolCommandSender((command) => window.drashti.tools.command(command));

const kind = new URLSearchParams(window.location.search).get('tool');
if (!isToolWindowKind(kind)) throw new Error('Unknown tool window');
const root = document.getElementById('root');
if (!root) throw new Error('Missing tool window root');
function ToolWindow() {
  const [platform, setPlatform] = useState('');
  const simple = useMode((state) => state.mode === 'simple');
  const problem = useNotice((state) => state.text);
  const help = useHelp((state) => state.on);
  useEffect(() => connectKeyHints(window), []);
  useEffect(
    () =>
      beforeModeChange(() => {
        const focused = document.activeElement;
        if (focused?.closest('[data-testid="what-is-this"], [data-what-is-this]'))
          document.querySelector<HTMLElement>('[data-testid="help-toggle"]')?.focus();
        dismissWhatIsThis();
      }),
    [],
  );
  useEffect(() => {
    connectEngine();
    connectMode();
    connectQuickBar();
    void window.drashti.app.getInfo().then((info) => setPlatform(info.platform));
  }, []);
  return (
    <OperateOnly.Provider value={simple}>
      <main
        className="min-h-screen bg-panel p-3"
        aria-label={kind === 'messages' ? 'Messages window' : 'Timers window'}
      >
        {kind === 'messages' ? <MessagesPanel standalone /> : <TimersPanel standalone />}
        <div className="mt-3 flex items-center justify-between gap-3">
          <UndoBar platform={platform} />
          <button
            type="button"
            data-testid="help-toggle"
            aria-pressed={help}
            onClick={toggleHelp}
            className="min-h-6 rounded-sm border border-field px-2 text-sm hover:bg-panel-2"
          >
            Help
          </button>
        </div>
        <ManualDialog allowExport={false} />
        {problem && (
          <p role="alert" className="mt-2 text-sm text-warning-fg">
            {problem}
          </p>
        )}
      </main>
    </OperateOnly.Provider>
  );
}
const report = (error: Parameters<typeof window.drashti.app.renderError>[0]) =>
  window.drashti.app.renderError(error);
const label = kind === 'messages' ? 'Messages window' : 'Timers window';
createRoot(root, {
  onUncaughtError: reportRenderError(label, 'uncaught', report),
  onCaughtError: reportRenderError(label, 'caught', report),
}).render(
  <StrictMode>
    <WindowBoundary reloadLabel="Reload this tool">
      <ToolWindow />
    </WindowBoundary>
  </StrictMode>,
);
