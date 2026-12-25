import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../../../shared/engine/state';
import type { EngineState } from '../../../../shared/engine/state';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { TOOL_IDS, type ToolId } from './tool-dock-state';
import type { ToolDockStatus as Status, ToolDockStatusFacts } from './tool-dock-status';
import { emptyToolDockFacts, projectToolStatuses } from './tool-dock-status';
import { ToolStatusRegion } from './ToolDockStatus';

/*
 * The running tools' marks change only what a button shows and its description; a screen reader working in another
 * tool heard none of it (WCAG 4.1.3 Status Messages, codex a11y27 MUST 1, from alpha.26). They say each change once,
 * politely, in one status region: since alpha.28 (ui29 P4c) the marks are in the tools' own buttons and the region
 * stands alone, outside the Tools toolbar. The real ToolStatusRegion runs here on its own hooks, without a page: its state
 * is kept between renders, and a render that sets state is drawn again at once, as React does. The stores it reads
 * are stand-ins: what the window holds before the show's state arrives, and the show's state given here.
 */

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], at: 0, dirty: false }));
const shown = vi.hoisted((): { engine: unknown } => ({ engine: null }));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  // Paint-only layout effects have no DOM in this announcement harness.
  useLayoutEffect: () => {
    hooks.at++;
  },
  useState: (initial: unknown) => {
    const index = hooks.at++;
    if (!(index in hooks.slots))
      hooks.slots[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [
      hooks.slots[index],
      (value: unknown) => {
        const next =
          typeof value === 'function' ? (value as (was: unknown) => unknown)(hooks.slots[index]) : value;
        if (Object.is(next, hooks.slots[index])) return;
        hooks.slots[index] = next;
        hooks.dirty = true;
      },
    ];
  },
}));
type Pick = (state: Record<string, unknown>) => unknown;
vi.mock('../../engine/engine-store', () => ({ useEngine: (pick: Pick) => pick({ state: shown.engine }) }));
vi.mock('../../chat/chat-store', () => ({
  useChat: (pick: Pick) => pick({ view: null, error: null }),
  useChatUnread: () => 0,
}));
vi.mock('../../midi/midi-store', () => ({
  useMidi: (pick: Pick) =>
    pick({ access: 'off', settings: { deviceName: null }, connected: false, learning: null, problem: null }),
}));
vi.mock('../../osc/osc-store', () => ({ useOsc: (pick: Pick) => pick({ status: null, error: null }) }));
vi.mock('../../video-inputs/video-inputs-store', () => ({
  useVideoInputs: (pick: Pick) => pick({ status: {}, access: 'unread' }),
}));

type Props = Record<string, unknown> & { children?: ReactNode };
interface Drawn {
  type: unknown;
  key: string | null;
  props: Props;
}
let props: Parameters<typeof ToolStatusRegion>[0];
let tree: ReactNode;

function drawn(at: ReactNode): Drawn[] {
  if (Array.isArray(at)) return (at as ReactNode[]).flatMap(drawn);
  if (!isValidElement(at)) return [];
  const element = at as ReactElement<Props>;
  return [{ type: element.type, key: element.key, props: element.props }, ...drawn(element.props.children)];
}
const words = (at: ReactNode): string =>
  Array.isArray(at)
    ? (at as ReactNode[]).map(words).join('')
    : typeof at === 'string' || typeof at === 'number'
      ? String(at)
      : isValidElement(at)
        ? words((at as ReactElement<Props>).props.children)
        : '';

// Whether a render set state (read through a call: the loop below cleared it before the render).
const redrawn = () => hooks.dirty;
/** One commit: render, and again at once while a render set state. */
function draw() {
  let renders = 0;
  do {
    hooks.dirty = false;
    hooks.at = 0;
    tree = ToolStatusRegion(props);
    if (++renders > 10) throw new Error('ToolStatusRegion kept setting state as it rendered');
  } while (redrawn());
}
function show(statuses: readonly Status[] | undefined, eligible: readonly ToolId[] = TOOL_IDS) {
  props = { ...(statuses === undefined ? {} : { statuses }), eligible };
  draw();
}
/** The one status region: nothing else it draws has role=status. */
function region(): Drawn {
  const all = drawn(tree).filter((node) => node.props['role'] === 'status');
  expect(all, 'one status region').toHaveLength(1);
  const [one] = all;
  if (!one) throw new Error('no status region');
  return one;
}
const said = () => words(region().props.children);
/** What it says them in: a new node each time it says something, so the same words said again are heard again. */
const saying = () => drawn(region().props.children).map((node) => String(node.key));

type Configure = (facts: ToolDockStatusFacts) => void;
function statuses(...configure: Configure[]): Status[] {
  const facts = emptyToolDockFacts();
  facts.engineAvailable = true;
  for (const step of configure) step(facts);
  return projectToolStatuses(facts);
}
const music =
  (paused: boolean): Configure =>
  (facts) => {
    Object.assign(facts.audio, { present: true, music: true, paused });
  };
const timersRunning =
  (count: number): Configure =>
  (facts) => {
    facts.timers.runningCount = count;
  };
const messagesShown =
  (count: number): Configure =>
  (facts) => {
    facts.messageCount = count;
  };
const chat =
  (unreadCount: number, hasError = false): Configure =>
  (facts) => {
    Object.assign(facts.chat, { available: true, unreadCount, hasError });
  };
function engineWithMessages(count: number): EngineState {
  const engine = initialEngineState();
  engine.layers.messages = Array.from({ length: count }, (_, i) => ({
    id: `placeholder-${String(i)}`,
    text: 'Placeholder message',
  }));
  return engine;
}

beforeEach(() => {
  hooks.slots = [];
  hooks.at = 0;
  shown.engine = null;
});

describe('the running tools say what changes, once (WCAG 4.1.3; codex a11y27 MUST 1)', () => {
  it('have one polite status region, standing alone with no button in it, saying nothing as they first draw', () => {
    show(statuses(music(false), timersRunning(1), chat(2)));
    const status = region();
    expect(status.props['aria-live']).toBe('polite');
    expect(status.props['aria-atomic']).toBe('true');
    expect(String(status.props['className'])).toContain('sr-only');
    expect(said()).toBe('');
    // The region is all it draws (alpha.28, ui29 P4c: the marks are in the tools' buttons, ToolRail): no button, no
    // group, so it lies outside the Tools toolbar and inside no button.
    const [root] = drawn(tree);
    expect(root?.props['role']).toBe('status');
    expect(root?.props['data-testid']).toBe('tool-status-said');
    expect(drawn(tree).filter((node) => node.type === 'button' || node.props['role'] === 'group')).toEqual(
      [],
    );
  });

  it('say a change in the tool’s own words, once, and nothing more as they are drawn again', () => {
    show(statuses(music(false)));
    show(statuses(music(true)));
    expect(said()).toBe('Audio: music paused');
    const once = saying();
    expect(once).toHaveLength(1);
    for (let i = 0; i < 3; i++) show(statuses(music(true)));
    expect(said()).toBe('Audio: music paused');
    expect(saying()).toEqual(once);
  });

  it('say a tool that starts and a tool that stops', () => {
    show(statuses());
    show(statuses(timersRunning(1)));
    expect(said()).toBe('Timers: 1 running');
    show(statuses());
    expect(said()).toBe('Timers: no longer running');
  });

  it('say what changed in one update together, in the tools’ order', () => {
    show(statuses(music(false)));
    show(statuses(messagesShown(1), music(true)));
    expect(said()).toBe('Audio: music paused. Messages: 1 message shown');
  });

  it('say new Chat messages as they come, and never a count already said as they are read', () => {
    show(statuses());
    show(statuses(chat(1)));
    expect(said()).toBe('Chat: 1 new message');
    const first = saying();
    // Read: its mark goes, and nothing is said.
    show(statuses());
    expect(said()).toBe('Chat: 1 new message');
    expect(saying()).toEqual(first);
    // A new one: the same words, said again.
    show(statuses(chat(1)));
    expect(said()).toBe('Chat: 1 new message');
    expect(saying()).not.toEqual(first);
    show(statuses(chat(3)));
    expect(said()).toBe('Chat: 3 new messages');
    const three = saying();
    // Some of them read: a smaller count, already said on the way up.
    show(statuses(chat(2)));
    expect(said()).toBe('Chat: 3 new messages');
    expect(saying()).toEqual(three);
    show(statuses(chat(2, true)));
    expect(said()).toBe('Chat: 2 new messages; needs attention');
  });

  it('mark what they say of Chat private, and only that', () => {
    show(statuses());
    show(statuses(chat(1)));
    expect(region().props[REPORT_PRIVATE_ATTR]).toBe('');
    show(statuses(chat(1), music(false)));
    expect(said()).toBe('Audio: music playing');
    expect(region().props[REPORT_PRIVATE_ATTR]).toBeUndefined();
  });

  it('say nothing as a tool’s place comes or goes with the tools on offer', () => {
    const fewer = TOOL_IDS.filter((id) => id !== 'timers');
    show(statuses(timersRunning(1)));
    show(statuses(timersRunning(1)), fewer);
    expect(said()).toBe('');
    show(statuses(timersRunning(1)));
    expect(said()).toBe('');
    show(statuses());
    expect(said()).toBe('Timers: no longer running');
  });

  it('say nothing of what is already up as the window first reads the show, then its changes', () => {
    show(undefined);
    expect(said()).toBe('');
    shown.engine = engineWithMessages(1);
    show(undefined);
    expect(said()).toBe('');
    shown.engine = engineWithMessages(2);
    show(undefined);
    expect(said()).toBe('Messages: 2 messages shown');
  });
});
