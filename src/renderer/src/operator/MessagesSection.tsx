import { lazy, Suspense } from 'react';
import { useOperateOnly } from '../simple/simple-features-store';
import { Button } from '../ui/Button';
import { MessageSquare, Plus } from '../ui/icons';
import { LIVE_SECTION, Panel } from '../ui/Panel';
import { Loading } from '../ui/States';
import { openToolEditor } from './tool-windows';

const Content = lazy(() => import('./MessagesPanel').then((module) => ({ default: module.MessagesPanel })));

/** Keep the disclosure root and its focus owner mounted; only its opened body needs the message code. */
export function MessagesPanel() {
  const operateOnly = useOperateOnly();
  return (
    <Panel
      help="messages"
      title="Messages"
      icon={MessageSquare}
      {...LIVE_SECTION}
      remember="messages"
      data-testid="messages"
      bodyClassName="min-h-20 space-y-2 px-3 pb-3"
      actions={
        operateOnly ? undefined : (
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => void openToolEditor('messages', null)}>
            New message
          </Button>
        )
      }
    >
      <Suspense fallback={<Loading immediate label="Loading the messages…" className="min-h-20" />}>
        <Content />
      </Suspense>
    </Panel>
  );
}
