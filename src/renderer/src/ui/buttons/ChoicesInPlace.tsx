import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { matchesAll, searchWords } from '../../../../shared/library/search';
import { ANSWERS31, MORPH31, play31 } from '../../motion/answers/answers';
import type { Box31 } from '../../motion/console/console-choice-motion';
import { CONSOLE_MOTION30 } from '../../motion/console/console-motion';
import { inset31 } from '../../motion/showpieces/cut';
import { ConsoleChoicePill } from './ConsoleChoicePill';
import { controlClass } from '../panels/Field';
import { Check } from '../drawing/icons';
import { onPagePress } from './page-press';
import { consoleAnswerMotion30 } from './use-console-motion';
import './choices-in-place.css';

/*
 * What a dropdown offers, opened with the mouse (alpha.31; the owner's recordings of 25 Dec). Two to four short choices
 * open in the key itself: a groove of its height with a pill that glides to the one chosen, and it is a key again. More
 * than ten are a list with a search line. The dropdown stays what it is (Field.tsx Select): the keyboard, a screen reader
 * and every list between have the system's own, and so has one with no room beside it.
 */
interface Choice {
  at: number;
  says: string;
  off: boolean;
  group: string | null;
}
const choicesOf = (select: HTMLSelectElement): Choice[] =>
  [...select.options].flatMap((option, at) => {
    const group = option.parentElement instanceof HTMLOptGroupElement ? option.parentElement : null;
    const off = option.disabled || (group?.disabled ?? false);
    return option.hidden ? [] : [{ at, says: option.label, off, group: group?.label ?? null }];
  });

/** As the system's own list does it: what listens to the dropdown hears the change. */
function choose(select: HTMLSelectElement, at: number): void {
  if (at === select.selectedIndex) return;
  select.selectedIndex = at;
  for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, { bubbles: true }));
}

/** The row as the key it came from: the chosen words where the key has them, and cut to the key. */
export function shutRow(key: Box31, row: Box31, word: number): Keyframe {
  const spare = key.left + key.width - row.left - row.width;
  // It covers the key all the way: it never moves off it to bring the words there.
  const by = Math.min(key.left - row.left, Math.max(spare, key.left - word));
  const left = key.left - by - row.left;
  return {
    transform: `translateX(${by.toFixed(2)}px)`,
    clipPath: inset31(row, [0, row.width - left - key.width, 0, left], '9px'),
  };
}
const openRow = (row: Box31): Keyframe => ({
  transform: 'translateX(0px)',
  clipPath: inset31(row, [-2, -2, -2, -2], '9px'),
});

const TAKEN = '[data-a11y-picture], [data-live-preview], [data-show-control]';
/** Beside its key the row lies over what is there, as any menu does: never over a picture, a show control or another panel. */
function free(select: HTMLSelectElement, key: DOMRect, left: number, wide: number): boolean {
  if (left < 4 || left + wide > window.innerWidth - 4) return false;
  const panel = select.closest('[role="dialog"], section') ?? document.body;
  const y = key.top + key.height / 2;
  for (let x = left; x <= left + wide; x += 6) {
    if (x >= key.left && x <= key.right) continue;
    const under = document.elementsFromPoint(x, y).find((one) => one.closest('[data-choices-here]') === null);
    if (!under || !panel.contains(under) || under.closest(TAKEN)) return false;
  }
  return true;
}

interface Opened {
  select: HTMLSelectElement;
  onClose: () => void;
}

const CONTROLS =
  'button, input, select, textarea, a, label, summary, [role="button"], [role="slider"], [tabindex]';
/** Whether a control looks out from under it. The show's own are none of these: they answer at once, as ever. */
function looksOut(target: EventTarget | null, box: DOMRectReadOnly): boolean {
  const control = target instanceof Element ? target.closest(CONTROLS) : null;
  if (!control || control.closest('[data-show-control]')) return false;
  const { left, right, top, bottom } = control.getBoundingClientRect();
  return left < box.right && right > box.left && top < box.bottom && bottom > box.top;
}
/** The rest of this press is nobody's; the next one is its own again. */
function noOnes(): void {
  const rest = ['mousedown', 'pointerup', 'mouseup', 'click'];
  const eat = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'click') stop();
  };
  const stop = () => {
    for (const type of rest) window.removeEventListener(type, eat, true);
    window.removeEventListener('pointerdown', stop, true);
  };
  for (const type of rest) window.addEventListener(type, eat, true);
  window.addEventListener('pointerdown', stop, true);
}

/**
 * A press elsewhere, another window, a scroll under it and Esc close it, as they do the system's own list. On a control it
 * half covers a press does only that.
 */
function useShuts(box: { current: HTMLElement | null }, { select, onClose }: Opened, keys: boolean): void {
  const shut = useRef(onClose);
  useEffect(() => {
    shut.current = onClose;
  });
  useEffect(() => {
    const mine = (target: EventTarget | null) =>
      target instanceof Node && (box.current?.contains(target) === true || select.contains(target));
    // Heard before the page hears them: a scroll of the list itself is no reason, nor is a field that loses the keyboard.
    const away = ({ type, target }: Event) => {
      if (type === 'scroll' ? !mine(target) : target === window) shut.current();
    };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        select.focus({ preventScroll: true });
      } else if (keys) return;
      // In the row a key is the dropdown's or the show's, as ever: only the row goes.
      shut.current();
    };
    const stop = onPagePress((target) => {
      if (!mine(target)) shut.current();
    });
    const press = (event: Event) => {
      const at = box.current?.getBoundingClientRect();
      if (!at || mine(event.target) || !looksOut(event.target, at)) return;
      event.preventDefault();
      event.stopPropagation();
      noOnes();
      shut.current();
    };
    window.addEventListener('pointerdown', press, true);
    const heard = ['blur', 'resize', 'scroll'];
    for (const type of heard) window.addEventListener(type, away, true);
    window.addEventListener('keydown', key, true);
    return () => {
      stop();
      window.removeEventListener('pointerdown', press, true);
      for (const type of heard) window.removeEventListener(type, away, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [box, select, keys]);
}
const nameOf = (select: HTMLSelectElement) =>
  select.getAttribute('aria-label') ?? select.labels[0]?.textContent ?? undefined;

function Row({ select, onClose }: Opened) {
  const holder = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [choices] = useState(() => choicesOf(select));
  const [chosen, setChosen] = useState(select.selectedIndex);
  const gone = useRef(false);
  const shut = () => {
    if (!gone.current) onClose();
  };
  /** Out of its key, or back into it. */
  const move = (opens: boolean, on: Element | null | undefined, delay = 0) => {
    const node = row.current;
    if (!node || !on || !consoleAnswerMotion30()) return false;
    const box = node.getBoundingClientRect();
    const frames = [
      { ...shutRow(select.getBoundingClientRect(), box, on.getBoundingClientRect().left), opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { ...openRow(box), opacity: 1 },
    ];
    play31(
      node,
      frames,
      {
        duration: ANSWERS31.grow,
        delay,
        easing: MORPH31,
        direction: opens ? 'normal' : 'reverse',
        fill: 'both',
      },
      opens ? undefined : shut,
    );
    return true;
  };
  useShuts(row, { select, onClose }, false);
  useLayoutEffect(() => {
    const node = row.current;
    if (!node) return;
    const held = holder.current;
    gone.current = false;
    const key = select.getBoundingClientRect();
    // On whole pixels, or a line of the key would show under it.
    const top = Math.floor(key.top);
    node.style.minWidth = `${String(Math.ceil(key.width))}px`;
    node.style.height = `${String(Math.ceil(key.bottom) - top)}px`;
    held?.showPopover();
    const wide = node.getBoundingClientRect().width;
    const left = [Math.floor(key.left), Math.ceil(key.right) - wide].find((at) =>
      free(select, key, at, wide),
    );
    if (left === undefined) {
      held?.hidePopover();
      select.showPicker();
      onClose();
      return;
    }
    node.style.left = `${String(left)}px`;
    node.style.top = `${String(top)}px`;
    move(true, node.querySelector('[aria-checked="true"]'));
    return () => {
      gone.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);
  // Its holder is the window's size and cuts off what goes past it: a row that starts from beyond the window's edge made
  // the page wider for as long, a scroll bar along its foot where bars take room.
  return (
    <div ref={holder} popover="manual" data-choices-holder="">
      <div
        ref={row}
        role="radiogroup"
        aria-label={nameOf(select)}
        data-choices-here="row"
        data-console-choice-group=""
        data-testid="choices-row"
        onClick={(event) => event.stopPropagation()}
      >
        <ConsoleChoicePill
          group={`choices:${select.id}`}
          value={String(chosen)}
          selected="[aria-checked='true']"
        />
        {choices.map(({ at, says, off }) => (
          <button
            key={at}
            type="button"
            role="radio"
            aria-checked={at === chosen}
            disabled={off}
            tabIndex={-1}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              const same = at === chosen;
              choose(select, at);
              setChosen(at);
              if (row.current) row.current.inert = true;
              // The pill is there first, and then it is a key again.
              if (!move(false, event.currentTarget, same ? 0 : CONSOLE_MOTION30.move * 0.7)) onClose();
            }}
          >
            {says}
          </button>
        ))}
      </div>
    </div>
  );
}

function List({ select, onClose }: Opened) {
  const box = useRef<HTMLDivElement>(null);
  const [choices] = useState(() => choicesOf(select));
  const [typed, setTyped] = useState('');
  const [marked, setMarked] = useState(select.selectedIndex);
  const id = useId();
  const words = searchWords(typed);
  const found = choices.filter(({ says, group }) => matchesAll(words, searchWords(`${says} ${group ?? ''}`)));
  const can = found.filter(({ off }) => !off);
  const on = can.find(({ at }) => at === marked) ?? can[0];
  useShuts(box, { select, onClose }, true);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const key = select.getBoundingClientRect();
    const under = window.innerHeight - key.bottom - 12;
    const above = under < 220 && key.top - 12 > under;
    node.style.width = `${String(Math.max(key.width, 248))}px`;
    node.style.maxHeight = `${String(Math.min(360, above ? key.top - 12 : under))}px`;
    node.showPopover();
    const seen = node.getBoundingClientRect();
    node.style.left = `${String(Math.max(4, Math.min(key.left, window.innerWidth - seen.width - 4)))}px`;
    node.style.top = `${String(above ? key.top - seen.height - 4 : key.bottom + 4)}px`;
    node.querySelector('input')?.focus({ preventScroll: true });
    if (!consoleAnswerMotion30()) return;
    const cut = above ? ([seen.height, 0, 0, 0] as const) : ([0, 0, seen.height, 0] as const);
    play31(
      node,
      [{ clipPath: inset31(seen, cut, '9px') }, { clipPath: inset31(seen, [0, 0, 0, 0], '9px') }],
      {
        duration: ANSWERS31.grow,
        easing: MORPH31,
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);
  // The marked one is in sight, among those found too.
  const now = on?.at;
  useLayoutEffect(() => {
    box.current?.querySelector('[data-marked]')?.scrollIntoView({ block: 'nearest' });
  }, [now, typed]);
  const take = (at: number) => {
    choose(select, at);
    select.focus({ preventScroll: true });
    onClose();
  };
  const press = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (event.key === 'Tab') {
      // On from the dropdown, as from any other.
      select.focus({ preventScroll: true });
      onClose();
      return;
    }
    if (step === 0 && event.key !== 'Enter') return;
    event.preventDefault();
    if (step === 0) {
      if (on) take(on.at);
      return;
    }
    const next = can[(can.findIndex(({ at }) => at === on?.at) + step + can.length) % can.length];
    if (next) setMarked(next.at);
  };
  return (
    <div
      ref={box}
      popover="manual"
      data-choices-here="list"
      data-testid="choices-list"
      onClick={(event) => event.stopPropagation()}
    >
      <input
        type="text"
        role="combobox"
        aria-expanded
        aria-autocomplete="list"
        aria-controls={id}
        aria-activedescendant={on && `${id}-${String(on.at)}`}
        aria-label={`Search: ${nameOf(select) ?? ''}`}
        placeholder="Search"
        autoComplete="off"
        spellCheck={false}
        value={typed}
        className={controlClass}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={press}
      />
      <ul id={id} role="listbox" aria-label={nameOf(select)} data-follow="">
        {found.map(({ at, says, off, group }, i) => [
          group !== null && group !== found[i - 1]?.group && (
            <li key={`${String(at)}:`} role="presentation" className="d-label">
              {group}
            </li>
          ),
          <li
            key={at}
            id={`${id}-${String(at)}`}
            role="option"
            aria-selected={at === select.selectedIndex}
            aria-disabled={off || undefined}
            data-marked={at === on?.at ? '' : undefined}
            data-follow-row=""
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (!off) take(at);
            }}
          >
            <span>{says}</span>
            {at === select.selectedIndex && <Check size={14} aria-hidden="true" />}
          </li>,
        ])}
      </ul>
      {found.length === 0 && (
        <p role="status" className="px-2 pb-2 text-sm text-muted">
          Nothing here is called “{typed.trim()}”.
        </p>
      )}
    </div>
  );
}

export function ChoicesInPlace(props: Opened) {
  return props.select.options.length <= 4 ? <Row {...props} /> : <List {...props} />;
}
