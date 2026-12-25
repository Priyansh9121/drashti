import { retargetConsole30 } from '../../motion/console/console-transition';
import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ReactNode, RefObject } from 'react';
import {
  answering31,
  drawTick31,
  isTick31,
  ownAnswer31,
  play31,
  sameButForNumbers31,
  swapWords31,
  WORDS31,
  wordsIn31,
  wordsOut31,
} from '../../motion/answers/answers';
import { useWorkLight31, WorkLight31 } from '../movement/Answers31';
import {
  acceptSuccess30,
  CONSOLE_MOTION30,
  CONSOLE_OUT30,
  workProgress30,
} from '../../motion/console/console-motion';
import type { SuccessKey30 } from '../../motion/console/console-motion';
import { pulseOwn31 } from '../../motion/showpieces/pulse';
import type { Icon } from '../drawing/icons';
import { consoleAnswerMotion30, consoleKeyboardEpoch30, useConsoleMotion30 } from './use-console-motion';
import './console-button-motion.css';
import { workPercent30 } from '../movement/work-morph';

/**
 * A button's words. When they change (Save, Saving…, Saved) the old ones lift out and the new rise in, and a light
 * crosses them while they say that work is running (motion/answers/answers.ts); never on a show control, nor when it is another
 * control's press that changed them (a toggle in the editor, and Save's words): that has its own answer.
 */
function ButtonWord30({ children }: { children: string | number }) {
  const host = useRef<HTMLSpanElement>(null);
  const words = String(children);
  const said = useRef(words);
  const working = useWorkLight31(host, words);
  useLayoutEffect(() => {
    const was = said.current;
    said.current = words;
    const node = host.current;
    const control = node?.closest('[data-console-button30]');
    if (!node || !control || was === words || sameButForNumbers31(was, words)) return;
    if (ownAnswer31(control)) swapWords31(node, was);
  }, [words]);
  return (
    <span
      ref={host}
      data-console-label30=""
      data-console-motion-paint30=""
      data-working31={working ? '' : undefined}
    >
      {working ? (
        <>
          <span>{children}</span>
          <WorkLight31 words={words} />
        </>
      ) : (
        children
      )}
    </span>
  );
}

/** Work's own words give way to Done, and Done to them again, as any button's words do. */
export function useWorkWords31(label: RefObject<HTMLSpanElement | null>, done: boolean): void {
  const was = useRef(done);
  useLayoutEffect(() => {
    if (was.current === done) return;
    was.current = done;
    const [first, last] = label.current?.children ?? [];
    if (!first || !last || !answering31() || label.current?.closest('[data-show-control]')) return;
    const [comes, goes] = done ? [last, first] : [first, last];
    play31(comes, wordsIn31(), WORDS31);
    // It is hidden at rest: seen only while it lifts out.
    play31(
      goes,
      wordsOut31().map((frame) => ({ ...frame, visibility: 'visible' })),
      WORDS31,
    );
  }, [label, done]);
}

/** Words written round a name (“{name}”…) are one run, as the page itself lays them: a part each, the button's gap parted them. */
const inOneRun31 = (children: ReactNode): ReactNode => {
  const parts = Children.toArray(children);
  const said = (part: unknown): part is string | number =>
    typeof part === 'string' || typeof part === 'number';
  if (parts.length < 2 || !parts.some((part, i) => i > 0 && said(part) && said(parts[i - 1])))
    return children;
  const runs: typeof parts = [];
  for (const part of parts) {
    const last = runs.at(-1);
    if (said(part) && said(last)) runs[runs.length - 1] = `${String(last)}${String(part)}`;
    else runs.push(part);
  }
  return runs;
};

/** Only text nodes gain paint wrappers: a public button and its layout never move. */
export function buttonWords30(children: ReactNode): ReactNode {
  return Children.map(inOneRun31(children), (child) => {
    if ((typeof child === 'string' && child.trim()) || typeof child === 'number')
      return <ButtonWord30>{child}</ButtonWord30>;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment)
      return cloneElement(child, undefined, buttonWords30(child.props.children));
    return child;
  });
}

/** Intrinsic measurement stays the original label; reported percent never resizes the public target. */
export function buttonPlainWords30(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) =>
      typeof child === 'string' || typeof child === 'number'
        ? String(child)
        : isValidElement<{ children?: ReactNode }>(child)
          ? buttonPlainWords30(child.props.children)
          : '',
    )
    .join('');
}

const iconKeys30 = new WeakMap<Icon, string>();
let iconSequence30 = 0;
const iconKey30 = (icon: Icon): string => {
  const known = iconKeys30.get(icon);
  if (known) return known;
  const key = `console-icon-${++iconSequence30}`;
  iconKeys30.set(icon, key);
  return key;
};
/** An icon that is not there yet, or no longer: small and soft. */
export const ICON_AWAY30 = {
  opacity: '0',
  transform: `scale(${String(CONSOLE_MOTION30.iconScale)})`,
  filter: 'blur(4px)',
};
export const ICON_THERE30 = { opacity: '1', transform: 'scale(1)', filter: 'blur(0px)' };
/** The same little icon's identity changes; no control or readable text is blurred. */
export function ConsoleIcon30({
  icon: Shape,
  size,
  className,
  strokeWidth,
}: {
  icon: Icon;
  size: number;
  className?: string;
  strokeWidth?: number;
}) {
  const enabled = useConsoleMotion30();
  const [glyph, setGlyph] = useState<{ now: Icon; old: Icon | null; enabled: boolean }>({
    now: Shape,
    old: null,
    enabled,
  });
  if (glyph.now !== Shape || glyph.enabled !== enabled)
    setGlyph({
      now: Shape,
      old: enabled && consoleAnswerMotion30() && glyph.now !== Shape ? glyph.now : null,
      enabled,
    });
  const old = glyph.old;
  const host = useRef<HTMLSpanElement>(null);
  const generation = useRef(0);
  useLayoutEffect(() => {
    const node = host.current;
    const mine = ++generation.current;
    if (!node || !old) return;
    const incomingNode = node.children[1],
      outgoingNode = node.children[0];
    if (!(incomingNode instanceof HTMLElement) || !(outgoingNode instanceof HTMLElement)) return;
    const options = { duration: CONSOLE_MOTION30.swap, easing: CONSOLE_OUT30 };
    const eligible = enabled && consoleAnswerMotion30() && node.closest('[data-show-control]') === null;
    const incoming = retargetConsole30(incomingNode, ICON_THERE30, options, eligible, ICON_AWAY30);
    retargetConsole30(outgoingNode, ICON_AWAY30, options, eligible, ICON_THERE30);
    const clear = () => {
      if (generation.current === mine)
        setGlyph((current) => (current.now === Shape ? { ...current, old: null } : current));
    };
    if (incoming) {
      incoming.onfinish = clear;
      incoming.oncancel = clear;
    } else clear();
  }, [old, Shape, enabled]);
  // A tick that takes the icon's place (Copy, then Copied) draws itself.
  const shown = useRef(Shape);
  useLayoutEffect(() => {
    if (shown.current === Shape) return;
    shown.current = Shape;
    const svg = host.current?.querySelector(':scope > span:last-child > svg');
    if (isTick31(svg) && !svg?.closest('[data-show-control]')) drawTick31(svg);
  }, [Shape]);
  const stroke = strokeWidth === undefined ? {} : { strokeWidth };
  const Old = old;
  return (
    <span
      ref={host}
      data-console-icon30=""
      data-console-motion-paint30=""
      className={className}
      style={{ display: 'inline-grid', width: size, height: size }}
      aria-hidden="true"
    >
      <span
        key={Old ? iconKey30(Old) : 'empty'}
        style={{ gridArea: '1 / 1', display: 'grid', placeItems: 'center', width: size, height: size }}
      >
        {Old && enabled && <Old size={size} {...stroke} />}
      </span>
      <span
        key={iconKey30(Shape)}
        style={{ gridArea: '1 / 1', display: 'grid', placeItems: 'center', width: size, height: size }}
      >
        <Shape size={size} {...stroke} />
      </span>
    </span>
  );
}

export interface ButtonWork30 {
  /** Pass idle from the beginning to reserve Done's intrinsic room without resizing. */
  workState?: 'idle' | 'busy' | 'done';
  /** Undefined means unknown. Zero is real reported progress. */
  workProgress?: number;
  workId?: string;
  /** A new identity only after the operation actually succeeded. */
  successKey?: SuccessKey30;
}
export function useButtonPaint30({ workState, workProgress, workId, successKey }: ButtonWork30) {
  const enabled = useConsoleMotion30();
  const [paint, setPaint] = useState<{
    seen: SuccessKey30 | undefined;
    done: SuccessKey30 | undefined;
    enabled: boolean;
    workId?: string;
    workMoves: boolean;
  }>({ seen: successKey, done: undefined, enabled, workId, workMoves: false });
  const request = useRef<{ pointer: boolean; epoch: number; control: HTMLElement | null }>({
    pointer: false,
    epoch: -1,
    control: null,
  });
  const capturePointer = (pointer: boolean, control: HTMLElement) => {
    request.current = {
      pointer: pointer && consoleAnswerMotion30(),
      epoch: consoleKeyboardEpoch30(),
      control,
    };
  };
  const heard = useRef(successKey);
  useEffect(() => {
    const allowed =
      request.current.pointer &&
      request.current.epoch === consoleKeyboardEpoch30() &&
      consoleAnswerMotion30();
    setPaint((current) => {
      const signal = acceptSuccess30(current.seen, successKey);
      if (!signal.accepted && current.enabled === enabled && current.workId === workId) return current;
      return {
        seen: signal.last,
        done: signal.accepted && workState === 'done' ? successKey : current.done,
        enabled,
        workId,
        workMoves: current.workId !== workId ? allowed : current.workMoves,
      };
    });
    if (acceptSuccess30(heard.current, successKey).accepted && enabled && allowed)
      pulseOwn31(request.current.control);
    heard.current = successKey;
    if (successKey !== undefined) request.current.pointer = false;
  }, [successKey, enabled, workId, workState]);
  const [returned, setReturned] = useState<SuccessKey30 | undefined>(undefined);
  useEffect(() => {
    if (workState !== 'done' || successKey === undefined) return;
    const timer = window.setTimeout(() => setReturned(successKey), CONSOLE_MOTION30.progress);
    return () => window.clearTimeout(timer);
  }, [workState, successKey]);
  useEffect(() => {
    if (paint.done === undefined) return;
    const timer = window.setTimeout(
      () => setPaint((current) => ({ ...current, done: undefined })),
      CONSOLE_MOTION30.doneHold + CONSOLE_MOTION30.progress,
    );
    return () => window.clearTimeout(timer);
  }, [paint.done]);
  const percent = workPercent30(workState, workProgress);
  const bar =
    enabled && paint.workMoves && (workState === 'busy' || (workState === 'done' && returned !== successKey));
  return {
    enabled,
    capturePointer,
    bar,
    /** How the work shows: the face becomes the bar; or, where nothing may move, a known count is a bar at its foot. */
    morph: bar ? 'bar' : workState === 'busy' && percent !== null ? 'count' : undefined,
    percent,
    done:
      workState === 'done' &&
      paint.done !== undefined &&
      paint.done === successKey &&
      (!enabled || !paint.workMoves || returned === successKey),
  };
}

export function ButtonPaint30({
  enabled,
  shine = false,
  workState,
  workProgress,
}: ButtonWork30 & { enabled: boolean; shine?: boolean }) {
  const progress = workProgress30(workState, workProgress);
  return (
    <>
      {enabled && shine && (
        <span aria-hidden="true" data-console-shine30="">
          <span data-console-motion-paint30="" />
        </span>
      )}
      {workState !== undefined && (enabled || workState === 'busy' || workState === 'done') && (
        <span
          aria-hidden="true"
          data-console-work-face30=""
          data-console-motion-paint30=""
          // With nothing moving the button keeps its own ground (it is not the face's owner): one here hid its colour.
          style={
            enabled
              ? {
                  backgroundColor: shine
                    ? 'var(--console-work-face-ground30, var(--color-primary))'
                    : 'var(--console-work-face-ground30, var(--color-panel-3))',
                  backgroundImage: shine
                    ? 'var(--console-work-face-image30, var(--console-primary-image, none))'
                    : 'none',
                }
              : undefined
          }
        >
          {(workState === 'busy' || workState === 'done') && (
            <span data-console-work30={progress === undefined ? 'unknown' : 'known'}>
              <span
                data-console-motion-paint30=""
                style={progress === undefined ? undefined : { transform: `scaleX(${progress})` }}
              />
            </span>
          )}
        </span>
      )}
    </>
  );
}

/** Confirmed show feedback paints one inert ring without rerendering the LIVE transport. */
export function pulseButton30(target: HTMLButtonElement | null): void {
  if (!target?.isConnected || !consoleAnswerMotion30()) return;
  target.querySelector(':scope > [data-console-ring30]')?.remove();
  const paint = target.ownerDocument.createElement('span');
  paint.setAttribute('aria-hidden', 'true');
  paint.dataset['consoleRing30'] = '';
  paint.dataset['consoleMotionPaint30'] = '';
  const remove = () => {
    paint.removeEventListener('animationend', remove);
    paint.removeEventListener('animationcancel', remove);
    paint.remove();
  };
  paint.addEventListener('animationend', remove, { once: true });
  paint.addEventListener('animationcancel', remove, { once: true });
  target.append(paint);
}
