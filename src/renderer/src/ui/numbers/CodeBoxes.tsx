import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { InputHTMLAttributes, KeyboardEvent, MouseEvent, Ref } from 'react';
import {
  answering31,
  ANSWERS31,
  byKey31,
  moving31,
  play31,
  shakeFrames31,
} from '../../motion/answers/answers';
import { CONSOLE_LINEAR30 } from '../../motion/console/console-motion';
import type * as Drops from '../../motion/showpieces/code-drops';
import { runFigures } from '../../motion/showpieces/figures-run';
import type { Reads } from './code-figures';
import { keptOf, MOST_TYPED, placeOf, readTyped, TICK_WIDE, tickPath } from './code-figures';
import './code-boxes.css';
import type { DataAttributes } from '../drawing/cx';
import { cx } from '../drawing/cx';
import { useField } from '../panels/Field';

/*
 * A code in boxes (alpha.31, the owner's recording of 25 Dec): six figures that pair a phone or a node, or an access
 * token's seven fours. One real field lies over the boxes, its own letters unseen, so typing, pasting a whole code, a
 * phone's code from a message, undo and a screen reader are as in any field; the boxes are a drawing of what it holds, not text.
 * Entered, the field draws in and its boxes swell out of it like drops (motion/showpieces/code-drops.ts); a yes runs them
 * together into a tick. Nothing waits for any of it, and by key, or with less motion asked for, each is there at once.
 */

/** Its drawing in movement, once it is there: what does not come is only not seen. */
let drops: typeof Drops | undefined;
const fetchDrops = () =>
  import('../../motion/showpieces/code-drops').then(
    (code) => {
      drops = code;
    },
    () => undefined,
  );

/** Whether this page moves now, and whether for what is as large as the whole row. */
function movesHere(row: HTMLElement, large: boolean): boolean {
  const { hidden, body, documentElement } = row.ownerDocument;
  const { interfaceMotion = 'lively', perf } = documentElement.dataset;
  // On a phone every figure is a key's, and no hand has a mouse.
  if (hidden || interfaceMotion === 'off' || (byKey31(row.ownerDocument) && !body.matches('.web')))
    return false;
  if (large && (interfaceMotion !== 'lively' || perf === 'light' || perf === 'minimal')) return false;
  return !['(prefers-reduced-motion: reduce)', '(forced-colors: active)'].some(
    (q) => window.matchMedia(q).matches,
  );
}

/** The boxes and what stands in them. In the middle of six there is a little more room, as a code is read out. */
function Boxes({ boxes, size, letters, at }: { boxes: number; size: number; letters: string; at?: number }) {
  const here = at === undefined ? -1 : Math.min(at, boxes * size - 1);
  return Array.from({ length: boxes }, (_, box) => (
    <span
      key={box}
      data-code-box=""
      data-code-at={Math.floor(here / size) === box ? '' : undefined}
      data-half={size === 1 && box * 2 === boxes ? '' : undefined}
    >
      {Array.from({ length: size }, (_cell, i) => {
        const place = box * size + i;
        const letter = letters.charAt(place);
        return (
          <span
            key={i}
            data-code-cell={letter === '' ? 'empty' : ''}
            data-letter={letter === '' ? undefined : letter}
            data-code-at={place === here ? '' : undefined}
          />
        );
      })}
    </span>
  ));
}

/** A code to be read from this window and typed somewhere else: one text over its boxes, so it is copied as one. */
export function CodeShown({
  code,
  className,
  ...data
}: { code: string; className?: string } & DataAttributes) {
  const row = useRef<HTMLParagraphElement>(null);
  // Its figures run through others as it comes.
  useLayoutEffect(() => (row.current && answering31() ? runFigures(row.current) : undefined), [code]);
  return (
    <p
      ref={row}
      role="img"
      aria-label={code.split('').join(' ')}
      data-code-row="shown"
      className={cx('tabular-nums', className)}
      {...data}
    >
      <Boxes boxes={code.length} size={1} letters={code} />
      <span data-code-text="">{code}</span>
    </p>
  );
}

export function CodeBoxes({
  boxes,
  size = 1,
  reads,
  value,
  onChange,
  state = 'typing',
  invalid,
  refused = 0,
  swells = 'entered',
  onTaken,
  className,
  ref,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'size'> &
  DataAttributes & {
    /** How many boxes, and how many letters in each. */
    boxes: number;
    size?: number;
    /** What each letter typed is read as (ui/numbers/code-figures.ts). The value stays as it was typed. */
    reads: Reads;
    value: string;
    onChange: (typed: string) => void;
    /** `waiting` for the answer: it can be read, not changed. `taken`: the answer was yes. */
    state?: 'typing' | 'waiting' | 'taken';
    invalid?: boolean;
    /** How often it was refused: once more, and it shakes again in the same words. */
    refused?: number;
    /** When the boxes come out of the field: as it is first shown, or as it is entered. */
    swells?: 'shown' | 'entered';
    /** The tick is drawn; at once where nothing moves. */
    onTaken?: () => void;
    ref?: Ref<HTMLInputElement>;
  }) {
  const tie = useField(props);
  const wrong = invalid ?? tie['aria-invalid'] ?? false;
  const letters = readTyped(value, reads).slice(0, boxes * size);
  const full = letters.length === boxes * size;
  const row = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useImperativeHandle<HTMLInputElement | null, HTMLInputElement | null>(ref, () => field.current);
  const [open, setOpen] = useState(false);
  const [caret, setCaret] = useState(0);
  const playing = useRef<() => void>(undefined);
  const byHand = useRef(false);

  const opens = () => {
    if (open) return;
    setOpen(true);
    const node = row.current;
    if (node && drops && movesHere(node, true)) playing.current = drops.swellOut(node);
  };

  useEffect(() => {
    let gone = false;
    void fetchDrops().then(() => {
      if (!gone && swells === 'shown') opens();
    });
    return () => {
      gone = true;
      playing.current?.();
    };
    // Once, as it is first shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A figure rolls in as it is typed, and falls out as it is taken away.
  const before = useRef(letters);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = letters;
    const node = row.current;
    if (!node || !drops || letters.length === was.length || !movesHere(node, false)) return;
    const cells = [...node.querySelectorAll<HTMLElement>('[data-code-cell]')];
    for (const [i, cell] of cells.slice(was.length, letters.length).entries()) drops.rollIn(cell, i);
    for (const [i, cell] of cells.slice(letters.length, was.length).entries())
      drops.fallOut(cell, was.charAt(letters.length + i));
  }, [letters]);

  // Full, and gone back to one of its letters: the next one typed takes that one's place.
  const over = (place: number) => {
    const node = field.current;
    if (!node) return;
    const from = placeOf(value, place, reads);
    node.setSelectionRange(from, Math.min(from + 1, value.length));
    setCaret(place);
  };
  useLayoutEffect(() => {
    const node = field.current;
    if (!full || !node?.matches(':focus')) return;
    const { selectionStart: from, selectionEnd: to } = node;
    if (from !== null && from === to && from < value.length)
      over(readTyped(value.slice(0, from), reads).length);
    // Only as what it holds changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Refused: once, side to side. A window of ours whose fields all answer so does it itself (answers-bindings.ts).
  const said = useRef({ wrong, refused });
  useEffect(() => {
    const was = said.current;
    said.current = { wrong, refused };
    const node = row.current;
    if (!wrong || !node || (was.wrong && was.refused === refused) || moving31(node.ownerDocument)) return;
    if (movesHere(node, false))
      play31(node, shakeFrames31(), { duration: ANSWERS31.shake, easing: CONSOLE_LINEAR30 });
  }, [wrong, refused]);

  useEffect(() => {
    const node = row.current;
    if (state !== 'waiting' || !node || !drops || !movesHere(node, true)) return;
    const waits = drops.waitsAlong([...node.querySelectorAll<HTMLElement>('[data-code-box]')]);
    return () => {
      for (const one of waits) one.cancel();
    };
  }, [state]);

  // Before the next effect: where nothing moves it calls this at once, and the last drawing's knew of no yes yet.
  const taken = useRef(onTaken);
  useLayoutEffect(() => {
    taken.current = onTaken;
  });
  useLayoutEffect(() => {
    const node = row.current;
    if (state !== 'taken' || !node) return;
    playing.current?.();
    const done = () => taken.current?.();
    if (drops && movesHere(node, true)) playing.current = drops.runTogether(node, done);
    else done();
  }, [state]);

  // From what the field itself holds: as it is typed, `value` is still what it was before.
  const caretAt = (node: HTMLInputElement) => {
    setCaret(readTyped(node.value.slice(0, Math.min(node.selectionStart ?? 0, MOST_TYPED)), reads).length);
  };

  /** The letter under the pointer is the one to be typed over; past the last, the next is typed on. */
  const pressed = (event: MouseEvent) => {
    const node = field.current;
    if (event.detail > 1 || !node || node.selectionStart !== node.selectionEnd) return;
    const cells = [...(row.current?.querySelectorAll('[data-code-cell]') ?? [])];
    const on = cells.findIndex((cell) => event.clientX <= cell.getBoundingClientRect().right);
    over(on < 0 ? letters.length : Math.min(on, letters.length));
  };
  const keyed = (event: KeyboardEvent<HTMLInputElement>) => {
    props.onKeyDown?.(event);
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (by === 0 || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const from = readTyped(value.slice(0, event.currentTarget.selectionStart ?? 0), reads).length;
    over(Math.min(letters.length, Math.max(0, from + by)));
  };

  return (
    <span
      ref={row}
      data-code-row={size === 1 ? 'figures' : 'letters'}
      data-open={open || value !== '' || state !== 'typing' ? '' : undefined}
      data-state={state}
      data-wrong={wrong ? '' : undefined}
      data-disabled={props.disabled ? '' : undefined}
      className="rounded-md"
      onPointerDown={() => {
        byHand.current = true;
      }}
    >
      <span aria-hidden="true" data-code-boxes="">
        <Boxes boxes={boxes} size={size} letters={letters} at={Math.min(caret, letters.length)} />
      </span>
      {state === 'taken' && (
        <svg aria-hidden="true" data-code-tick="" viewBox="-24 -20 48 40" width={48} height={40}>
          <path d={tickPath()} strokeWidth={TICK_WIDE} />
        </svg>
      )}
      <input
        ref={field}
        type="text"
        autoComplete="off"
        spellCheck={false}
        autoCapitalize={size === 1 ? undefined : 'characters'}
        inputMode={size === 1 ? 'numeric' : undefined}
        {...props}
        {...tie}
        aria-invalid={wrong ? true : undefined}
        aria-busy={state === 'waiting' ? true : undefined}
        readOnly={state !== 'typing'}
        value={value}
        data-code-field=""
        className={cx('w-full rounded-md bg-transparent', className)}
        onChange={(event) => {
          caretAt(event.target);
          onChange(keptOf(event.target.value, boxes, size, reads, readTyped(value, reads).length));
        }}
        onSelect={(event) => {
          caretAt(event.currentTarget);
          props.onSelect?.(event);
        }}
        onFocus={(event) => {
          if (byHand.current) opens();
          else setOpen(true);
          byHand.current = false;
          props.onFocus?.(event);
        }}
        onClick={pressed}
        onKeyDown={keyed}
      />
    </span>
  );
}
