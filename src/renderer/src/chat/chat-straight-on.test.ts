import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChatOperatorView, ChatResult } from '../../../shared/phones/chat';
import { ChatContentsView } from './ChatSection';
import { setChatDraft, useChat } from './chat-store';

/*
 * The next message, typed straight on after Send (alpha.31): the box let the keyboard go, so its letters were the show's
 * keys in the hall: "b" was Black-out, each space Next. Drawn without a DOM. Placeholder words only.
 */
const box = vi.hoisted(() => ({ focus: vi.fn(), blur: vi.fn() }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (first: unknown) => [first, () => undefined],
  useEffect: () => undefined,
  useRef: () => ({ current: box }),
  useId: () => 'line',
}));
vi.mock('../ui/buttons/SendButton', () => ({
  SendButton: 'button',
  useSending: () => ({ key: { current: null }, says: 'send', send: (how: () => Promise<boolean>) => how() }),
}));
vi.mock('../operator/layout/columns/drawer-gutter', () => ({ useDrawerGutter: () => 0 }));

const VIEW: ChatOperatorView = {
  day: '2026-12-25',
  messages: [],
  people: [],
  members: [],
  invite: null,
  reachable: true,
};
type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];
/** The text box, as it is drawn now. */
const drawn = () => {
  const { draft, error, peopleOpen } = useChat.getState();
  const contents = ChatContentsView({
    view: VIEW,
    operateOnly: false,
    networkOn: true,
    error,
    draft,
    onDraft: setChatDraft,
    peopleOpen,
    onPeopleOpen: () => undefined,
  });
  const composer = elements(contents).find((node) => 'onDraft' in node.props);
  if (!composer) throw new Error('No text box');
  const parts = elements((composer.type as (props: object) => ReactNode)(composer.props));
  const field = parts.find((node) => node.props['data-testid'] === 'chat-text-box');
  if (!field) throw new Error('No text box');
  return field.props;
};
const enter = () =>
  (drawn()['onKeyDown'] as (e: object) => void)({
    key: 'Enter',
    shiftKey: false,
    nativeEvent: { isComposing: false },
    preventDefault: () => undefined,
    currentTarget: box,
  });

const sent: string[] = [];
let answer: (result: ChatResult) => void = () => undefined;
beforeEach(() => {
  sent.length = 0;
  box.blur.mockClear();
  Object.assign(globalThis, {
    document: { activeElement: null, querySelector: () => null },
    window: {
      drashti: {
        chat: {
          send: (text: string) => {
            sent.push(text);
            return new Promise<ChatResult>((done) => {
              answer = done;
            });
          },
        },
      },
    },
  });
});
afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
  delete (globalThis as { window?: unknown }).window;
});
const answered = async (result: ChatResult) => {
  answer(result);
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

it('is written in the box: it keeps the keyboard, and is empty at once', async () => {
  setChatDraft('Placeholder one');
  enter();
  expect(drawn()['value']).toBe('');
  expect(drawn()).toHaveProperty('data-chat-box');
  // Enter again, held or in haste, has nothing to send.
  enter();
  setChatDraft('Placeholder tw');
  await answered({ ok: true, view: VIEW });
  expect(sent).toEqual(['Placeholder one']);
  expect(drawn()['value'], 'what was typed meanwhile').toBe('Placeholder tw');
  expect(box.blur).not.toHaveBeenCalled();
});

it('is sent though the one before it is still on its way', () => {
  for (const words of ['Placeholder one', 'Placeholder two']) {
    setChatDraft(words);
    enter();
  }
  expect(sent).toEqual(['Placeholder one', 'Placeholder two']);
});

it('one that did not go is in the box again, before what was typed since, and why is said', async () => {
  for (const since of ['', 'Placeholder tw']) {
    setChatDraft('Placeholder one');
    enter();
    if (since !== '') setChatDraft(since);
    await answered({ ok: false, message: 'Placeholder reason' } as ChatResult);
    expect(drawn()['value']).toBe(since === '' ? 'Placeholder one' : `Placeholder one\n${since}`);
    expect(useChat.getState().error).toBe('Placeholder reason');
  }
  expect(box.blur).not.toHaveBeenCalled();
});
