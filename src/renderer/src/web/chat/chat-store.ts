import { create } from 'zustand';
import {
  CHAT_API,
  CHAT_HISTORY_MAX,
  CHAT_REFUSAL,
  type ChatEvent,
  type ChatMessage,
  type ChatPhoneView,
  chatDeletePath,
} from '../../../../shared/phones/chat';
import { api } from '../device';
import { followChat, onChatEvent, onOnline } from '../feed';
import { oneAtATime } from '../one-at-a-time';
import { alertNewMessage, armAlerts } from './chat-alert';
import { keepChatName, keptChatName } from './chat-name';
import { chatNameProblem, chatTextProblem, newFromOthers, tidyChatName, unreadStill } from './chat-words';

/*
 * The phone's chat (QA23-CHAT-1): the day's group chat of everyone paired with this Drashti computer, kept by Drashti
 * (Main checks who may read and post, the sizes and the rate: shared/phones/chat.ts). The page reads the whole day's chat
 * when it opens and again each time the feed is back online or the phone wakes, so it catches up on what came
 * meanwhile; in between the feed brings each message, the people and Clear chat as they happen. A message from
 * someone else that arrives while the page is shown buzzes or sounds (chat-alert.ts); one not seen yet (the chat not
 * in view) is unread and shows a banner. The name, given once, is kept on the phone and given to Drashti again
 * whenever Drashti does not have it (after a restart, the next day).
 */

interface ChatView {
  /** The day's chat as last read and told (null until the first read is in). */
  chat: ChatPhoneView | null;
  /** This phone in the chat (its own messages are on the right), as Drashti says. */
  me: string | null;
  /** The name this phone gave (asked once), or null. */
  name: string | null;
  /** Why the last read, name, send or delete did not work, in Drashti's or the page's words. */
  problem: string | null;
  sending: boolean;
  /** A message of this phone's own being deleted for everyone (alpha.27), by id. */
  deleting: string | null;
  /** Messages from others not seen yet, by id. */
  unread: string[];
  /** The newest of them, shown in a banner until seen or put away. */
  banner: ChatMessage | null;
  /** The chat is on the screen now (its tab, its side or its page open, and the page shown). */
  inView: boolean;
  /**
   * A view of the show is on the Remote's screen (the Show tab, a tablet's show column or presenter column): no
   * banner (it would move or cover the show's controls under the finger) and no sound (it would be heard in the
   * sabha); the count, and an Android phone's spaced buzz, which moves nothing (lead 2, for the owner).
   */
  showOnScreen: boolean;
}

export const useChat = create<ChatView>(() => ({
  chat: null,
  me: null,
  name: null,
  problem: null,
  sending: false,
  deleting: null,
  unread: [],
  banner: null,
  inView: false,
  showOnScreen: false,
}));

/** At most one buzz or sound in this long (ms): a busy chat never beeps through the sabha. */
export const ALERT_GAP_MS = 5000;
let alertedAt = -Infinity;

/** The day's newest messages, as many as Drashti keeps (the oldest go first). */
const newest = (messages: readonly ChatMessage[]): ChatMessage[] =>
  messages.length > CHAT_HISTORY_MAX ? messages.slice(-CHAT_HISTORY_MAX) : [...messages];

const shown = (): boolean => typeof document === 'undefined' || document.visibilityState === 'visible';

/**
 * Messages from others that came: unread with a banner while the chat is not in view, and (`live`: told by the feed
 * while the page is shown) a buzz or a sound.
 */
function heard(news: readonly ChatMessage[], live: boolean): void {
  const last = news.at(-1);
  if (!last) return;
  const { inView, showOnScreen, chat } = useChat.getState();
  if (!inView)
    useChat.setState((s) => ({
      // Only those still in the list (it keeps the day's newest).
      unread: unreadStill([...s.unread, ...news.map((m) => m.id)], chat?.messages ?? []),
      banner: showOnScreen ? null : last,
    }));
  if (!live || !shown()) return;
  const now = Date.now();
  if (now - alertedAt < ALERT_GAP_MS) return;
  // Only a buzz or a sound that happened holds the next one back (none before a first tap, or an iPhone on the show).
  if (alertNewMessage(showOnScreen ? { sound: false } : {}) !== 'none') alertedAt = now;
}

/**
 * A read's answer as the whole list: what came after `after` added to what this page has (`since` is that message),
 * or, when Drashti no longer has it (`since` null: cleared, a new day, or more than it keeps came), the day's whole
 * list in its place.
 */
function withWhatCame(view: ChatPhoneView, after: string | undefined): ChatPhoneView {
  // What was deleted for everyone meanwhile (alpha.27) goes from what this page has.
  const gone = new Set(view.deleted);
  const had = useChat.getState().chat?.messages ?? [];
  if (after === undefined || view.since !== after) return view;
  // What the feed told while the answer was on its way comes after it.
  const upTo = had.findIndex((m) => m.id === after) + 1 || had.length;
  const came = new Set(view.messages.map((m) => m.id));
  const others = (some: ChatMessage[]) => some.filter((m) => !came.has(m.id));
  const all = [...others(had.slice(0, upTo)), ...view.messages, ...others(had.slice(upTo))];
  return { ...view, messages: newest(all.filter((m) => !gone.has(m.id))) };
}

/** A message deleted for everyone (alpha.27): out of the list, unread and banner, wherever it was. */
function gone(id: string): void {
  useChat.setState((s) => ({
    chat: s.chat && { ...s.chat, messages: s.chat.messages.filter((m) => m.id !== id) },
    unread: s.unread.filter((u) => u !== id),
    banner: s.banner?.id === id ? null : s.banner,
  }));
}

/** The chat as Drashti has it now: what is new in it is heard (never with a buzz: it is a catch-up). */
function took(view: ChatPhoneView): void {
  const { chat: before, unread, banner } = useChat.getState();
  const news = newFromOthers(before?.messages ?? null, view.messages, view.you.id);
  useChat.setState({
    chat: view,
    me: view.you.id,
    unread: unreadStill(unread, view.messages),
    banner: banner && view.messages.some((m) => m.id === banner.id) ? banner : null,
  });
  heard(news, false);
}

/**
 * How many events the feed has told. One told while an answer was on its way may be newer than it, on a connection of
 * its own: a message would be lost with the list put in its place, a deleted one be back. So the chat is read once more.
 */
let events = 0;

/** Give Drashti this phone's name; null when taken, or why not in Drashti's words. */
async function giveName(name: string): Promise<string | null> {
  const before = events;
  const answer = await api<{ chat: ChatPhoneView }>(CHAT_API.name, { method: 'POST', body: { name } });
  if (!answer.ok) return answer.message;
  took(answer.chat);
  if (events !== before) void read();
  return null;
}

/** One read at a time, and one more if asked meanwhile (one-at-a-time.ts). */
const read = oneAtATime(async () => {
  const before = events;
  // Only what came after the last message this page has (review M4); none yet, the whole day.
  const after = useChat.getState().chat?.messages.at(-1)?.id;
  const answer = await api<{ chat: ChatPhoneView }>(
    after === undefined ? CHAT_API.read : `${CHAT_API.read}?after=${encodeURIComponent(after)}`,
  );
  if (!answer.ok) {
    useChat.setState({ problem: answer.message });
    return;
  }
  useChat.setState({ problem: null });
  took(withWhatCame(answer.chat, after));
  // The name kept on this phone, given again when Drashti has none (or another): asked once, never again.
  const { name } = useChat.getState();
  if (name !== null && answer.chat.you.name !== name) {
    const wrong = await giveName(name);
    if (wrong) useChat.setState({ problem: wrong });
  }
  if (events !== before) void read();
});

/** A chat event from the feed, as it happens. */
function told(event: ChatEvent): void {
  events += 1;
  const { chat } = useChat.getState();
  if (!chat) return;
  switch (event.kind) {
    case 'message': {
      const m = event.message;
      if (chat.messages.some((had) => had.id === m.id)) return;
      useChat.setState({ chat: { ...chat, messages: newest([...chat.messages, m]) } });
      if (m.from.id !== chat.you.id) heard([m], true);
      return;
    }
    case 'deleted':
      gone(event.id);
      return;
    case 'people':
      useChat.setState({ chat: { ...chat, people: event.people } });
      return;
    case 'cleared':
      useChat.setState({ chat: { ...chat, day: event.day, messages: [] }, unread: [], banner: null });
      // Who is in it, and this phone's name, as Drashti has them after it (a new day starts without names).
      void read();
      return;
  }
}

let started = false;

/** Follow the day's chat on this page (once). */
export function startChat(): void {
  if (started) return;
  started = true;
  useChat.setState({ name: keptChatName() });
  followChat();
  armAlerts();
  onChatEvent(told);
  onOnline(() => {
    void read();
  });
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void read();
    });
  void read();
}

/** Give (or change) this phone's name: null when Drashti took it (then kept on the phone), or why not. */
export async function setChatName(name: string): Promise<string | null> {
  const problem = chatNameProblem(name);
  if (problem) return problem;
  const tidy = tidyChatName(name);
  const wrong = await giveName(tidy);
  if (wrong) return wrong;
  keepChatName(tidy);
  useChat.setState({ name: tidy, problem: null });
  return null;
}

/** Send a message as this phone's person; true when Drashti took it (the text box is then emptied). */
export async function sendChat(text: string): Promise<boolean> {
  const { name, sending } = useChat.getState();
  if (sending) return false;
  const problem = name === null ? CHAT_REFUSAL.noName : chatTextProblem(text);
  if (problem) {
    useChat.setState({ problem });
    return false;
  }
  useChat.setState({ sending: true, problem: null });
  try {
    const answer = await api<{ message: ChatMessage }>(CHAT_API.send, { method: 'POST', body: { text } });
    if (!answer.ok) {
      useChat.setState({ problem: answer.message });
      return false;
    }
    // Shown at once; the feed's copy of the same message is then shown once (told() knows it by its id).
    const sent = answer.message;
    useChat.setState((s) => ({
      me: s.me ?? sent.from.id,
      chat:
        s.chat && !s.chat.messages.some((m) => m.id === sent.id)
          ? { ...s.chat, messages: newest([...s.chat.messages, sent]) }
          : s.chat,
    }));
    return true;
  } finally {
    useChat.setState({ sending: false });
  }
}

/**
 * Delete one of this phone's own messages for everyone (alpha.27): true when Drashti did (it goes from this page at
 * once; the feed tells every phone and the operator window). Drashti keeps it in the day's chat log.
 */
export async function deleteChat(id: string): Promise<boolean> {
  if (useChat.getState().deleting !== null) return false;
  useChat.setState({ deleting: id, problem: null });
  try {
    const answer = await api(chatDeletePath(id), { method: 'POST', body: {} });
    if (!answer.ok) {
      useChat.setState({ problem: answer.message });
      return false;
    }
    gone(id);
    return true;
  } finally {
    useChat.setState({ deleting: null });
  }
}

/** The chat came into view (or left it): seen, it has nothing unread and no banner. */
export function chatInView(on: boolean): void {
  useChat.setState(on ? { inView: true, unread: [], banner: null } : { inView: false });
}

/** A view of the show came onto the Remote's screen (or left it). */
export function chatShowOnScreen(on: boolean): void {
  useChat.setState(on ? { showOnScreen: true, banner: null } : { showOnScreen: false });
}

/** Put the banner away; its message stays unread until the chat is seen. */
export function dismissBanner(): void {
  useChat.setState({ banner: null });
}
