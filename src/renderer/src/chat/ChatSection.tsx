import { CountWords31 } from '../ui/numbers/CountWords';
import { useUnreadSource30 } from '../ui/drawing/UnreadBadge';
import { useChatOpen } from './ChatPop';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TOOL_ROW } from '../operator/tools/tool-row';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { ConfirmDialog } from '../ui/dialogs/Dialog';
import { Textarea } from '../ui/panels/Field';
import { FolderOpen, MessagesSquare, Trash2 } from '../ui/drawing/icons';
import { LIVE_SECTION, Panel } from '../ui/panels/Panel';
import { Faces } from '../ui/drawing/Faces';
import { useScrolls } from '../ui/lists/scrolls';
import { SendButton, useSending } from '../ui/buttons/SendButton';
import { TurningChevron } from '../ui/panels/TurningChevron';
import { LineFigure } from '../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../ui/panels/States';
import { openNetwork, useNetwork } from '../network/network-store';
import { useTimeOfDay } from '../render/timer/useNow';
import { useDrawerGutter } from '../operator/layout/columns/drawer-gutter';
import { useOperateOnly } from '../simple/simple-features-store';
import { ChatList } from './ChatList';
import { UnreadEnvelope, useUnreadMark } from './UnreadEnvelope';
import type { ChatInvite, ChatMember, ChatOperatorView } from '../../../shared/phones/chat';
import { CHAT_OPERATOR_ID } from '../../../shared/phones/chat';
import { REPORT_PRIVATE_ATTR } from '../../../shared/help/report-private';
import {
  chatAction,
  clearChatError,
  connectChat,
  giveBackChatDraft,
  markChatSeen,
  setChatDraft,
  useChat,
  useChatUnread,
} from './chat-store';
import {
  type ChatRow,
  chatRows,
  composerCheck,
  composerKey,
  DELETE_WORDS,
  REMOVE_ALL_WORDS,
  unreadWords,
} from './chat-view';

/*
 * The operator window's Chat section (alpha.23, QA23-CHAT-1; the owner: "a few people scan and a group is created,
 * with the same chat … user's name who message something like in whatsapp groups"): under LIVE, folded at each start
 * as every section there. The day's messages, WhatsApp-style, newest at the bottom; Send as the operator; any message
 * deleted for everyone (alpha.27, asked first); Clear chat (asked first); Open chat logs (alpha.27: the folder of the
 * day-by-day logs, which keep every message, deleted and cleared ones too); the people in it, each removed by
 * unpairing their phone (the Phones panel's own Remove); and a small count of new messages on its heading, folded or
 * not. Only in this window: never on an audience or stage screen.
 *
 * Simple Mode has it while Chat is chosen in Edit › Simple Mode Features… (off to begin with), reading, sending and
 * deleting a message only: Clear chat, the chat logs and removing a person stay Pro Mode's (OperateOnly), as the main
 * process's lock keeps them.
 *
 * The whole section is a box the page marks private (shared/help/report-private.ts), and so is its open part and the
 * Remove dialog's name: Report a Problem's picture of this window blanks them (main/report/private-parts.ts).
 */

/**
 * Cap scrollable content to the tool's actual room, leaving its 1 px scroll padding at each end.
 * Console keeps LIVE fixed at every height, so this applies above 740 px as well as in short windows.
 * Without a size container the viewport fallback does not constrain the existing clamped height.
 */
const WHOLE_IN_ROOM = 'max-h-[calc(100cqh-2px)]';

/** One stable message-box height per window, capped to the room available without moving LIVE. */
const MESSAGES_BOX = `h-[clamp(10rem,30vh,20rem)] min-h-0 ${WHOLE_IN_ROOM}`;

/** What Report a Problem's picture of the window blanks (the chat's words and names). */
const PRIVATE = { [REPORT_PRIVATE_ATTR]: '' };

/**
 * How a person is listed (core's M3: every chat phone is listed, named or not; one with no name yet has its device's
 * name, "Chat 3", and `named` false).
 */
const listedName = (m: ChatMember): string => (m.named ? m.name : `${m.name} (no name yet)`);

const KIND_WORDS: Record<ChatMember['kind'], string> = {
  remote: 'Remote',
  chat: 'Chat only',
};

/** The people in the chat, each with Remove… in Pro Mode, and Remove all chat phones there (O4 NET-10 C). */
export function ChatPeople({
  members,
  open,
  onOpen,
  canRemove,
  onRemove,
  onRemoveAll,
  removedAll = false,
}: {
  members: readonly ChatMember[];
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Whether this window may remove that person (Simple Mode: a chat phone only). */
  canRemove: (member: ChatMember) => boolean;
  onRemove: (member: ChatMember) => void;
  /** Remove all chat phones, asked first: Pro Mode's, as Clear chat (none in Simple Mode). */
  onRemoveAll?: () => void;
  /** Every chat phone was just removed by it: said where it was, until a chat phone joins again. */
  removedAll?: boolean;
}) {
  const [list, scrolls] = useScrolls();
  const chatPhones = members.some((m) => m.kind === 'chat');
  return (
    <div className="space-y-1.5" data-testid="chat-people">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => onOpen(!open)}
          className="-ml-1 flex min-h-6 items-center gap-0.5 rounded-sm px-1 text-xs text-muted hover:text-fg"
          data-testid="chat-people-toggle"
        >
          <TurningChevron open={open} />
          <span>
            <CountWords31 words={`People in the chat (${String(members.length)})`} />
          </span>
        </button>
        {!open && <Faces what="Connected" names={members.filter((m) => m.connected).map(listedName)} />}
      </div>
      {open && onRemoveAll && (
        // A line of one height with the button or without it, so nothing under it moves (a22-review-chat O-S1).
        <div className="flex h-7 items-center gap-2" data-testid="chat-remove-all-slot">
          {chatPhones && (
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              onClick={onRemoveAll}
              data-testid="chat-remove-all"
            >
              {REMOVE_ALL_WORDS.button}
            </Button>
          )}
          {/* There all along, so a screen reader hears it once it says something. */}
          <p role="status" className="text-xs text-muted" data-testid="chat-removed-all">
            {removedAll && !chatPhones ? REMOVE_ALL_WORDS.done : ''}
          </p>
        </div>
      )}
      {open &&
        (members.length === 0 ? (
          <p className="text-xs text-muted">No one is in the chat yet.</p>
        ) : (
          // A height of its own, whoever joins, so nothing under it moves (a22-review-chat O-S1); up to 740 px tall no
          // taller than the tools' box it scrolls in, as the messages (MESSAGES_BOX), so seen whole once scrolled to.
          <ul
            ref={list}
            aria-label="People in the chat"
            data-group-lift=""
            // Reached by the keyboard while it scrolls (Simple Mode's has no button in it).
            tabIndex={scrolls ? 0 : undefined}
            className={`h-28 space-y-1 overflow-y-auto pr-1 ${WHOLE_IN_ROOM}`}
            data-testid="chat-people-list"
          >
            {members.map((m) => (
              <li
                key={m.id}
                // A tool's row (ui/lists/cards.ts) that answers the pointer as every list's row does (d-row, P0's).
                className={cx(TOOL_ROW, 'd-row flex items-center gap-2 px-2 py-1')}
                data-testid="chat-person"
              >
                <span data-lift-face="" className="min-w-0 flex-1">
                  <span
                    className={cx(
                      'own-name block text-sm break-words [overflow-wrap:anywhere]',
                      // Without a name, muted, never italic: names may be Gujarati or Hindi (ui29 audit TL9).
                      m.named ? 'text-fg' : 'text-muted',
                    )}
                  >
                    {listedName(m)}
                  </span>
                  <span className="block text-xs text-muted">
                    {KIND_WORDS[m.kind]} · {m.connected ? 'Connected' : 'Not connected'}
                  </span>
                </span>
                {canRemove(m) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    aria-label={`Remove ${listedName(m)} from the chat`}
                    className="shrink-0"
                    onClick={() => onRemove(m)}
                    data-testid="chat-remove-person"
                  >
                    Remove…
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}

/** Nothing said yet today: who is in the chat, and how more join. */
export function ChatEmpty({ operateOnly }: { operateOnly: boolean }) {
  return (
    <EmptyState
      figure={<LineFigure name="message" />}
      title="No messages yet today"
      compact
      first
      data-testid="chat-empty"
    >
      {operateOnly
        ? 'Everyone whose phone is paired with Drashti by QR code is in the chat.'
        : 'Everyone whose phone is paired with Drashti by QR code is in the chat. For more people, show the Chat QR code in Phones.'}
    </EmptyState>
  );
}

/**
 * While the Chat QR lets phones join (shown from Phones, Pro Mode), the section says so, with Stop, in either mode
 * (core's S5: Simple Mode may stop it). A line that is always there, so nothing under it moves as the code ends.
 */
function InviteLine({ invite }: { invite: ChatInvite | null }) {
  const now = useTimeOfDay(1000);
  const left = invite ? Math.max(0, Math.ceil((invite.expiresAt - now) / 1000)) : 0;
  const time = `${String(Math.floor(left / 60))}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="flex h-7 items-center gap-2 text-xs text-muted" data-testid="chat-invite-slot">
      {left > 0 && (
        <>
          <span className="min-w-0 flex-1">{`Phones can join by the Chat QR code for ${time} more.`}</span>
          <Button
            size="sm"
            className="shrink-0"
            onClick={() => void chatAction((chat) => chat.endInvite())}
            data-testid="chat-section-invite-end"
          >
            Stop the Chat QR code
          </Button>
        </>
      )}
    </div>
  );
}

/**
 * The text box and Send: Enter sends, Shift+Enter starts a new line, Escape leaves the box. Its words are kept in the
 * store (`draft`). Sent, the box is empty at once and keeps the keyboard: until alpha.31 it let it go, and the next
 * message, typed straight on, was the show's keys in the hall ("b" Black-out, each space Next). What a clicker sends
 * goes on to the show from here (data-chat-box: operator/keys/handed-keys.ts).
 */
function Composer({ draft, onDraft }: { draft: string; onDraft: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const sending = useSending();
  const box = useRef<HTMLTextAreaElement>(null);
  const check = composerCheck(draft);
  const lineId = useId();
  const send = async () => {
    if (!check.canSend) return;
    setBusy(true);
    onDraft('');
    const went = await sending.send(
      async () => (await chatAction((chat) => chat.send(draft))).ok,
      () => document.querySelector('[data-testid="chat-messages-box"] li:last-child'),
    );
    if (!went) giveBackChatDraft(draft);
    // Send, come to with Tab, goes as the box is empty: the next message is typed in the box.
    if (document.activeElement === sending.key.current) box.current?.focus();
    setBusy(false);
  };
  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      data-testid="chat-composer"
    >
      <div className="flex items-end gap-1.5">
        <Textarea
          ref={box}
          aria-label="Message to the chat"
          aria-describedby={lineId}
          aria-invalid={!check.canSend && check.line !== null ? true : undefined}
          placeholder="Write a message"
          rows={2}
          value={draft}
          onChange={(e) => {
            onDraft(e.target.value);
          }}
          onKeyDown={(e) => {
            const does = composerKey({
              key: e.key,
              shiftKey: e.shiftKey,
              isComposing: e.nativeEvent.isComposing,
            });
            if (does === null) return;
            // Taken here: nothing else acts on it (the window's keys let a text box's keys go by anyway).
            e.preventDefault();
            if (does === 'send') void send();
            else e.currentTarget.blur();
          }}
          className="min-w-0 flex-1 resize-none px-2 py-1.5"
          data-chat-box=""
          data-testid="chat-text-box"
        />
        <SendButton
          type="submit"
          variant="primary"
          size="sm"
          sending={sending}
          more={check.canSend}
          busy={busy}
          disabled={!busy && !check.canSend}
          className="shrink-0"
          // The keyboard stays where it is: in the box, for the next message, or the show's.
          onMouseDown={(e) => e.preventDefault()}
          data-testid="chat-send"
        >
          Send
        </SendButton>
      </div>
      {/* A line of its own, there while nothing is said, so the people under it never move as it comes and goes. */}
      <p
        id={lineId}
        className={cx('min-h-4 text-xs', check.canSend ? 'text-muted' : 'text-warning-fg')}
        data-testid="chat-composer-line"
      >
        {check.line}
      </p>
    </form>
  );
}

/** The day's messages, kept at the newest while the operator is there (scrolled up, it stays where it was). */
function Messages({ view, onDelete }: { view: ChatOperatorView; onDelete: (row: ChatRow) => void }) {
  const list = useRef<HTMLDivElement | null>(null);
  const atEnd = useRef(true);
  // Whether it scrolls now (ui/lists/scrolls.ts): reached by the keyboard only while it does.
  const [watch, scrolls] = useScrolls();
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      list.current = el;
      watch(el);
    },
    [watch],
  );
  const rows = chatRows(view.messages, CHAT_OPERATOR_ID);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [view.messages]);
  return (
    <ChatList
      ref={ref}
      rows={rows}
      // It scrolls on its own, inside the box of one height (MESSAGES_BOX), reached by the keyboard while it scrolls.
      className="h-full overflow-y-auto pr-1"
      tabIndex={scrolls ? 0 : undefined}
      onScroll={() => {
        const el = list.current;
        if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
      }}
      onDelete={onDelete}
    />
  );
}

/** What the open section shows, as the stores have it (ChatContents reads them). */
export interface ChatContentsProps {
  view: ChatOperatorView | null;
  operateOnly: boolean;
  /** The phones' network is on and listening. */
  networkOn: boolean;
  error: string | null;
  draft: string;
  onDraft: (text: string) => void;
  peopleOpen: boolean;
  onPeopleOpen: (open: boolean) => void;
}

/**
 * The open section: the messages, the text box, the people, and the refusal of the last request, all in one box marked
 * private (Report a Problem's picture blanks it).
 */
export function ChatContentsView({
  view,
  operateOnly,
  networkOn,
  error,
  draft,
  onDraft,
  peopleOpen,
  onPeopleOpen,
}: ChatContentsProps) {
  const [removing, setRemoving] = useState<ChatMember | null>(null);
  const [removingAll, setRemovingAll] = useState(false);
  // A message to delete for everyone (alpha.27), asked first.
  const [deleting, setDeleting] = useState<ChatRow | null>(null);
  // Remove all chat phones done (O4 NET-10 C): ChatPeople says so while no chat phone is in.
  const [removedAll, setRemovedAll] = useState(false);
  // The tools' box's scrollbar's room kept while it does not scroll, so the messages are one width either way (Windows).
  const gutter = useDrawerGutter();
  return (
    <div
      {...PRIVATE}
      className="space-y-2"
      data-testid="chat-contents"
      style={gutter > 0 ? { paddingRight: gutter } : undefined}
    >
      {view === null ? (
        <Loading label="Loading the chat…" />
      ) : (
        <>
          {!view.reachable && (
            // Two lines of words at most (arrangement-live.css keeps their room).
            <div className="flex items-center gap-2" data-testid="chat-unreachable">
              <p className="min-w-0 flex-1 text-xs text-warning-fg">
                {networkOn || operateOnly
                  ? 'Phones cannot reach the chat now.'
                  : 'Phones are off: turn on Let paired phones and tablets connect.'}
              </p>
              {!networkOn && !operateOnly && (
                <Button size="sm" onClick={openNetwork}>
                  Open Phones
                </Button>
              )}
            </div>
          )}
          {/* One height, empty or full (a22-review-chat O-S1): a message coming in never moves Timers, Lower Thirds
              and the tools under the section while the operator's pointer is on them. */}
          <div
            className={MESSAGES_BOX}
            // Seen whole or not at all under a still LIVE block in a short window (operator/live/live-stand.ts).
            data-live-whole=""
            data-testid="chat-messages-box"
          >
            {view.messages.length === 0 ? (
              <ChatEmpty operateOnly={operateOnly} />
            ) : (
              <Messages
                view={view}
                onDelete={(row) => {
                  clearChatError();
                  setDeleting(row);
                }}
              />
            )}
          </div>
          <Composer draft={draft} onDraft={onDraft} />
          <InviteLine invite={view.invite} />
          {/* The last refusal, in a line that is always there (so nothing under it moves when one comes). */}
          <p role="alert" className="min-h-4 text-xs text-warning-fg" data-testid="chat-problem">
            {error}
          </p>
          <ChatPeople
            members={view.members}
            open={peopleOpen}
            onOpen={onPeopleOpen}
            // Simple Mode removes a chat phone, never a Remote (core's S5: Main bounds it).
            canRemove={(m) => !operateOnly || m.kind === 'chat'}
            onRemove={(m) => {
              clearChatError();
              setRemoving(m);
            }}
            // Pro Mode's only, as Clear chat (Main locks it in Simple Mode too).
            onRemoveAll={
              operateOnly
                ? undefined
                : () => {
                    clearChatError();
                    setRemovingAll(true);
                  }
            }
            removedAll={removedAll}
          />
          {deleting && (
            <ConfirmDialog
              title={DELETE_WORDS.question}
              confirmLabel={DELETE_WORDS.button}
              forGood
              onCancel={() => setDeleting(null)}
              onConfirm={() => {
                const id = deleting.id;
                setDeleting(null);
                // Gone from this window and every phone at once (Main); kept in the day's chat log.
                void chatAction((chat) => chat.delete(id));
              }}
              testId="chat-delete-confirm"
            >
              <p>{DELETE_WORDS.detail}</p>
            </ConfirmDialog>
          )}
          {removingAll && (
            <ConfirmDialog
              title={REMOVE_ALL_WORDS.question}
              confirmLabel={REMOVE_ALL_WORDS.button}
              forGood
              onCancel={() => setRemovingAll(false)}
              onConfirm={() => {
                setRemovingAll(false);
                // Every chat phone unpaired and cut off at once (Main); then said done where the button was.
                void chatAction((chat) => chat.removeChatPhones()).then((result) => {
                  if (result.ok) setRemovedAll(true);
                });
              }}
              testId="chat-remove-all-confirm"
            >
              <p>{REMOVE_ALL_WORDS.detail}</p>
            </ConfirmDialog>
          )}
          {removing && (
            <ConfirmDialog
              // Its name in the words below, marked private, never in the title (which is the dialog's name too).
              title="Remove this person from the chat?"
              confirmLabel="Remove"
              forGood
              onCancel={() => setRemoving(null)}
              onConfirm={() => {
                const who = removing;
                setRemoving(null);
                // Unpaired, whatever kind of device, and cut off from the chat and Drashti at once (Main).
                void chatAction((chat) => chat.remove(who.id));
              }}
              testId="chat-remove-confirm"
            >
              {/* The dialog lies over the window, outside the section's box: its name is marked on its own. */}
              <p>
                <span {...PRIVATE} className="font-medium text-fg">
                  <bdi>{removing.name}</bdi>
                  {removing.named ? '’s phone' : ' (no name yet)'}
                </span>{' '}
                is cut off at once, from the chat and from anything else it does with Drashti. To come back,
                it is paired again.
              </p>
            </ConfirmDialog>
          )}
        </>
      )}
    </div>
  );
}

/** The section's open part, from the stores. Open, everything in the chat is seen: the heading's count goes. */
export function ChatContents({ operateOnly }: { operateOnly: boolean }) {
  const view = useChat((s) => s.view);
  const error = useChat((s) => s.error);
  const draft = useChat((s) => s.draft);
  const peopleOpen = useChat((s) => s.peopleOpen);
  const networkOn = useNetwork((s) => s.status?.state === 'listening');
  useEffect(() => {
    markChatSeen();
  }, [view?.messages]);
  return (
    <ChatContentsView
      view={view}
      operateOnly={operateOnly}
      networkOn={networkOn}
      error={error}
      draft={draft}
      onDraft={setChatDraft}
      peopleOpen={peopleOpen}
      onPeopleOpen={(open) => useChat.setState({ peopleOpen: open })}
    />
  );
}

/** The Chat section under LIVE (Simple Mode's too, while it is chosen). */
export function ChatSection() {
  const openAsked = useChatOpen((s) => s.asked);
  const operateOnly = useOperateOnly();
  const unreadCount = useChatUnread();
  useUnreadSource30(unreadCount);
  // Where the tools have keys, it is the one on Chat's key that opens (operator/tools/ToolDockStatus.tsx).
  const mark = useUnreadMark(unreadCount, operateOnly);
  const empty = useChat((s) => (s.view?.messages.length ?? 0) === 0);
  const [clearing, setClearing] = useState(false);
  useEffect(() => {
    connectChat();
  }, []);
  return (
    <>
      <Panel
        help="chat"
        title="Chat"
        icon={MessagesSquare}
        {...LIVE_SECTION}
        remember="chat"
        openAsked={openAsked}
        // The whole section, folded or open, is blanked in Report a Problem's picture (a22-chat-core's ask), and its
        // open part again on its own (ChatContentsView).
        {...PRIVATE}
        data-testid="section-chat"
        bodyClassName="relative space-y-2 px-3 pb-3"
        badge={mark && <UnreadEnvelope {...mark} words={unreadWords(unreadCount)?.words} />}
        actions={
          operateOnly ? undefined : (
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={FolderOpen}
                title="Open the chat logs: every message, a file a day, on this computer"
                onClick={() => {
                  clearChatError();
                  void chatAction((chat) => chat.openLogs());
                }}
                data-testid="chat-open-logs"
              >
                Chat logs
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={Trash2}
                disabled={empty}
                onClick={() => setClearing(true)}
                data-testid="chat-clear"
              >
                Clear chat
              </Button>
            </>
          )
        }
      >
        <ChatContents operateOnly={operateOnly} />
      </Panel>
      {clearing && (
        <ConfirmDialog
          title="Clear the chat?"
          confirmLabel="Clear chat"
          forGood
          onCancel={() => setClearing(false)}
          onConfirm={() => {
            setClearing(false);
            void chatAction((chat) => chat.clear());
          }}
          testId="chat-clear-confirm"
        >
          <p>
            Today’s messages go, on this computer and on every phone in the chat. This cannot be undone. They
            stay in today’s chat log on this computer.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
