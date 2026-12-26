import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Envelope } from '../../chat/UnreadEnvelope';
import { useEngine } from '../../engine/engine-store';
import { answering31, byKey31, play31 } from '../../motion/answers/answers';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { engineNow } from '../../render/timer/clock';
import { Button } from '../../ui/buttons/Button';
import { TextInput } from '../../ui/panels/Field';
import { type Box31, from31 } from '../../ui/lists/follow-light';
import { ToolIdentityIcon } from '../../ui/drawing/Identity';
import { Search } from '../../ui/drawing/icons';
import { leaveTransient } from '../../ui/movement/transient-motion';
import { dispatch } from '../actions';
import { TOOL_BY_ID, TOOL_GROUPS } from '../live/live-tools';
import type { ToolDockNavigationProps } from './tool-dock-navigation';
import type { ToolId } from './tool-dock-state';
import { useToolStatuses } from './ToolDockStatus';
import { toolDeed } from './tool-deeds';
import { panelPlace } from './tool-panel-place';
import { foldToolPanel } from './tool-panel-store';
import { ToolWords } from './ToolWords';
import './tool-panel.css';

/** What else a tool is looked for by. */
const ALSO: Record<ToolId, string> = {
  audio: 'sound music kirtan player playlist volume',
  stage: 'speaker message note',
  messages: 'notice words announcement screens',
  chat: 'phones talk crew',
  timers: 'clock countdown stopwatch time minutes',
  'lower-thirds': 'names titles captions 3rds',
  'video-inputs': 'camera capture hdmi live',
  'qr-code': 'link scan website address',
  midi: 'keyboard pads keys',
  osc: 'network desk remote',
};
/** Every word that is typed begins one of the tool's. */
export function toolAnswers(id: ToolId, typed: string): boolean {
  const words = `${TOOL_BY_ID[id].name} ${ALSO[id]}`.toLowerCase().split(' ');
  return typed
    .toLowerCase()
    .trim()
    .split(/\s+/u)
    .every((part) => words.some((word) => word.startsWith(part)));
}

/** The open tool's own place: LIVE's part ends over it, with Next, a waiting cue, the warnings and what is under them. */
const TOOL = "[data-arrangement-slot='tool']";
/** What sounds now, with its time bar, and the levels under it. */
const LEVELS = "[data-testid='time-bar-row'], [data-testid='sound-levels']";
const MIDDLE = "[data-arrangement-slot='middle']";
const KEY = '.all-tools-key';
/** On a tool's place in the column that the panel lies over, also in part: it is not seen there (tool-panel.css). */
const UNDER = 'data-under-panel';
const boxOf = (part: string) => document.querySelector(part)?.getBoundingClientRect();
const px = (n: number) => `${String(n)}px`;

type Needs = Parameters<typeof panelPlace>[3];
/** Read once for so many tools: every reading lays the window out twice. */
const read = new Map<number, Needs>();
/** How tall it is with every tool in it: it keeps that size while one searches. */
function needsOf(panel: HTMLElement, tools: number): Needs {
  const known = read.get(tools);
  if (known) return known;
  const tall = (room: string) => {
    panel.dataset['room'] = room;
    return panel.offsetHeight;
  };
  const needs = { roomy: tall('roomy'), close: tall('close') };
  read.set(tools, needs);
  return needs;
}
/** Lays the panel where it may stand now, and says what of its column it lies over, if it grows from there. */
function lay(panel: HTMLElement, needs: Needs): Box31 | null {
  const column = boxOf("[data-tool-placement='rail'] [role='toolbar']");
  const middle = boxOf(MIDDLE);
  if (!column || !middle) return null;
  const place = panelPlace(
    column,
    { top: boxOf(TOOL)?.top ?? Infinity, bottom: boxOf(LEVELS)?.top ?? 0 },
    middle,
    needs,
  );
  panel.dataset['room'] = place.room;
  Object.assign(panel.style, { left: px(place.left), top: px(place.top), height: px(place.height) });
  panel.toggleAttribute('data-joined', place.joined);
  document.querySelectorAll("[data-tool-placement='rail'] .placed-tool-trigger").forEach((tool) => {
    tool.toggleAttribute(UNDER, place.joined && tool.getBoundingClientRect().bottom > place.top);
  });
  // The column ends where its last tool does, or lower than the panel will.
  const height = Math.max(1, Math.min(column.bottom - place.top, place.height));
  return place.joined ? { left: column.left, top: place.top, width: column.width, height } : null;
}
/** The column has its places back. */
function uncover(): void {
  document.querySelectorAll(`[${UNDER}]`).forEach((tool) => {
    tool.removeAttribute(UNDER);
  });
}

const FADE = { duration: CONSOLE_MOTION30.hover, easing: CONSOLE_OUT30 } as const;
const GROW = { duration: CONSOLE_MOTION30.handoff, easing: CONSOLE_OUT30 } as const;
/**
 * When a row begins and how long it comes (ms), and from how far to the right (px): the pane's edge has passed it by then,
 * so nothing is ever seen beside the pane, and the last one stands a quarter of a second after the press, as in the film.
 * The search is as wide as the pane, so it waits for nearly all of it.
 */
const ROW_MS = 120;
const ROWS = { after: 75, from: 12 } as const;
const SEARCH = { after: 96, from: 6 } as const;

/** From where a sign stood to where it stands, as large as it was. */
function fromPlace(was: DOMRect, now: DOMRect): string {
  const x = was.left + was.width / 2 - now.left - now.width / 2;
  const y = was.top + was.height / 2 - now.top - now.height / 2;
  return `translate(${px(x)}, ${px(y)}) scale(${String(was.width / now.width)})`;
}

/**
 * The column's pane grows to the panel's. The signs it lies over go from their places to their rows, in sight all the
 * way, and their names come beside them; every other row fades in, each just behind the one above it.
 */
function openOut(panel: HTMLElement, column: Box31 | null): void {
  if (!answering31()) return;
  if (!flourish31()) {
    play31(panel, [{ opacity: 0 }, { opacity: 1 }], FADE);
    return;
  }
  const from = column
    ? { transform: from31(column, panel.getBoundingClientRect()), opacity: 1 }
    : // From the middle's side: Back stands on the other.
      { transform: 'translateX(-24px)', opacity: 0 };
  // Every place is read before the first movement begins: one read after it would lay the window out again.
  const rows = [...panel.querySelectorAll('.tool-panel-find, .tool-panel-row, h3')].map((row) => {
    const sign = row.querySelector('[data-tool-icon]');
    const was = document
      .querySelector(`[${UNDER}] [data-tool-icon='${sign?.getAttribute('data-tool-icon') ?? ''}']`)
      ?.getBoundingClientRect();
    return { row, sign, came: sign && was ? fromPlace(was, sign.getBoundingClientRect()) : null };
  });
  const pane = panel.querySelector('.tool-panel-pane');
  if (pane) play31(pane, [from, { transform: 'none', opacity: 1 }], GROW);
  rows.forEach(({ row, sign, came }, i) => {
    const { after, from: right } = i === 0 ? SEARCH : ROWS;
    if (sign && came) play31(sign, [{ transform: came }, { transform: 'none' }], GROW);
    const comes = came
      ? row.querySelectorAll('.tool-panel-name, .tool-panel-now, .tool-panel-open ~ *')
      : [row];
    comes.forEach((part) => {
      play31(
        part,
        [
          { opacity: 0, transform: `translateX(${px(right)})` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: ROW_MS, easing: CONSOLE_OUT30, fill: 'backwards', delay: after + i * 4 },
      );
    });
  });
}

/**
 * Every tool with its whole name, what goes on in it, and the one thing most often done to that (tool-deeds.ts). A row
 * opens its tool as its place in the column does, and folds the panel; so does a press anywhere else, which does what it
 * always does.
 */
export function ToolPanel({
  eligible,
  selected,
  statuses,
  onSelect,
}: Pick<ToolDockNavigationProps, 'eligible' | 'selected' | 'statuses' | 'onSelect'>) {
  const panel = useRef<HTMLElement>(null);
  const layAgain = useRef(() => undefined);
  /** How many tools there were as it opened: what it is laid for, once. */
  const toolsAtOpening = useRef(eligible.length);
  const [typed, setTyped] = useState('');
  const state = useEngine((s) => s.state);
  const running = useToolStatuses(eligible, statuses);
  const groups = useMemo(
    () =>
      TOOL_GROUPS.map(({ name, tools }) => ({
        name,
        tools: tools.filter((id) => eligible.includes(id) && toolAnswers(id, typed)),
      })).filter(({ tools }) => tools.length > 0),
    [eligible, typed],
  );
  const first = groups[0]?.tools[0];

  // A cue waits, a warning comes, music starts: the panel gives way to it. Before the opening, which lays it itself.
  useLayoutEffect(() => {
    layAgain.current();
  }, [state]);
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const needs = needsOf(node, toolsAtOpening.current);
    openOut(node, lay(node, needs));
    // By mouse the keyboard stays with the show, whose keys go on.
    if (byKey31(document)) node.querySelector('input')?.focus({ preventScroll: true });
    layAgain.current = () => void lay(node, needs);
    const sizes = new ResizeObserver(layAgain.current);
    for (const part of [TOOL, MIDDLE]) {
      const seen = document.querySelector(part);
      if (seen) sizes.observe(seen);
    }
    return () => {
      sizes.disconnect();
      uncover();
      if (node.contains(document.activeElement))
        document.querySelector<HTMLElement>(`${KEY} button`)?.focus({ preventScroll: true });
      leaveTransient(node, 'pop');
    };
  }, []);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(`${KEY}, #all-tools`)) foldToolPanel();
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      foldToolPanel();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, []);

  const open = (id: ToolId) => {
    const byKeyboard = panel.current?.contains(document.activeElement) && byKey31(document);
    if (selected !== id) onSelect(id);
    // Its place in the column has the keyboard next, as a press there would leave it.
    if (byKeyboard) {
      uncover();
      document.querySelector<HTMLElement>(`[data-testid='tool-rail-${id}']`)?.focus({ preventScroll: true });
    }
    foldToolPanel();
  };
  /** On a row Space is the row's own, and what is typed goes on in the field: there, B would be Black-out in the hall. */
  const typedOn = (event: KeyboardEvent<HTMLElement>) => {
    const field = panel.current?.querySelector('input');
    if (event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey || event.target === field)
      return;
    event.stopPropagation();
    if (event.key !== ' ') field?.focus({ preventScroll: true });
  };
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      typedOn(event);
      return;
    }
    const stops = [...(panel.current?.querySelectorAll<HTMLElement>('input, .tool-panel-open') ?? [])];
    const row = event.target instanceof Element ? event.target.closest('.tool-panel-row') : null;
    const at = stops.findIndex((stop) => stop === event.target || row?.contains(stop));
    if (at < 0) return;
    event.preventDefault();
    event.stopPropagation();
    stops[(at + (event.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length]?.focus();
  };

  return (
    <section
      ref={panel}
      id="all-tools"
      aria-label="All tools"
      data-testid="all-tools"
      className="tool-panel"
      onKeyDown={keys}
      // A press by mouse leaves the keyboard where it is, with the show or in the field.
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      <i className="tool-panel-pane" />
      <div className="tool-panel-find">
        <Search size={14} aria-hidden="true" />
        <TextInput
          type="search"
          aria-label="Find a tool"
          placeholder="Find a tool…"
          spellCheck={false}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && first) open(first);
          }}
        />
      </div>
      <div className="tool-panel-list" data-follow="" data-follow-live="">
        {groups.map(({ name, tools }) => (
          <div key={name} role="group" aria-label={name}>
            <h3 aria-hidden="true">{name}</h3>
            {tools.map((id) => {
              const deed = toolDeed(id, state, engineNow());
              const status = running.find(({ toolId }) => toolId === id);
              return (
                <div
                  key={id}
                  className="tool-panel-row"
                  data-follow-row=""
                  data-chosen={selected === id ? '' : undefined}
                >
                  <button
                    type="button"
                    className="tool-panel-open"
                    data-testid={`all-tools-${id}`}
                    aria-current={selected === id ? 'true' : undefined}
                    onClick={() => {
                      open(id);
                    }}
                  >
                    <ToolIdentityIcon id={id} icon={TOOL_BY_ID[id].icon} size={24} />
                    <span className="tool-panel-name">{TOOL_BY_ID[id].name}</span>
                    <span className="tool-panel-now">
                      {id === 'chat' && status?.badge !== undefined && <Envelope size={14} />}
                      <ToolWords id={id} status={status} />
                    </span>
                  </button>
                  {deed && (
                    <Button
                      size="sm"
                      instant
                      aria-label={deed.says}
                      data-testid={`all-tools-${id}-key`}
                      onClick={() => void dispatch(deed.command)}
                    >
                      {deed.label}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {!first && <p className="px-3 py-2 text-xs text-muted">No tool of that name</p>}
      </div>
    </section>
  );
}
