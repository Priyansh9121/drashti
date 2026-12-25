import { useState } from 'react';
import type { StreamCompletion } from '../../../shared/stream/stream';
import { completionWords30 } from '../../../shared/stream/stream-completion';
import { useNotice } from '../operator/actions';
import { LinkWords31 } from '../ui/drawing/LinkWords';
import { Button, IconButton } from '../ui/buttons/Button';
import { Check, X } from '../ui/drawing/icons';
import { useArrival, useLeaving } from '../ui/movement/motion';
import { useNoticeArrival31 } from '../ui/dialogs/notice-arrival';
import { STREAM_FAILED } from './stream-failed-words';
import { streamAction, useStream } from './stream-store';
/** A single calm completion card in the existing notice place, in both modes. */
export function StreamCompletionNotice30() {
  const done = useStream((state) => state.status?.lastCompletion);
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (!done || dismissed === done.id) return null;
  return <Completion key={done.id} done={done} onDismiss={() => setDismissed(done.id)} />;
}

function Completion({ done, onDismiss }: { done: StreamCompletion; onDismiss: () => void }) {
  const ref = useLeaving<HTMLDivElement>('notice');
  useNoticeArrival31(ref, useArrival('notice'));
  return (
    <div
      ref={ref}
      role="status"
      data-testid="stream-completion30"
      data-notice-card=""
      className="pointer-events-auto mt-1 flex max-w-[min(22rem,100%)] items-start gap-2 rounded-md border border-line bg-panel px-3 py-2 text-xs text-fg"
    >
      <Check size={16} aria-hidden="true" className="shrink-0 text-accent" />
      <div className="min-w-0 flex-1">
        <p className="break-words tabular-nums">{completionWords30(done)}</p>
        <Button
          size="sm"
          className="mt-2"
          data-help-text-link30=""
          onClick={() => {
            if (!done.canOpen) {
              useStream.setState({ settingsOpen: true });
              return;
            }
            void streamAction(
              () => window.drashti.stream.openCompletion(done.id),
              done.kind === 'stream' ? STREAM_FAILED.openStream : STREAM_FAILED.openRecording,
            ).then((result) => {
              if (!result.ok) useNotice.setState({ text: result.message });
            });
          }}
        >
          <LinkWords31>
            {done.canOpen
              ? done.kind === 'stream'
                ? 'Open stream'
                : 'Open recording'
              : 'Open Stream settings'}
          </LinkWords31>
        </Button>
      </div>
      <IconButton icon={X} size="sm" label="Dismiss completion" onClick={onDismiss} />
    </div>
  );
}
