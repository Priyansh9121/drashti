import { useOperateOnly } from '../../simple/simple-features-store';
import { Button } from '../../ui/buttons/Button';
import { chunk31 } from '../../ui/chunk';
import { MessageSquare, Plus } from '../../ui/drawing/icons';
import { LIVE_SECTION, Panel } from '../../ui/panels/Panel';
import { Loading } from '../../ui/panels/States';
import { openToolEditor } from '../tools/tool-windows';

export const messagesPanel = chunk31(() => import('./MessagesPanel'));
const Content = messagesPanel.part(
  (m) => m.MessagesPanel,
  () => <Loading immediate label="Loading the messages…" className="min-h-20" />,
);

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
      <Content />
    </Panel>
  );
}
