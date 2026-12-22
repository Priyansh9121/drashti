import { privatePhoneBadge30 } from './unread-motion30';
import { retargetConsole30, trackConsoleAnimation30 } from '../motion/console-transition30';
import { useLayoutEffect, useRef } from 'react';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../motion/console-motion30';
import { consolePointerMotion30, useConsoleMotion30 } from './use-console-motion30';
export function numberRollFrames30(from: number, to: number, enabled: boolean): Keyframe[] | null {
  return !enabled || from === to
    ? null
    : [
        { transform: `translateY(${to > from ? 70 : -70}%)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ];
}
/** Text is always the real current value. A departing clone is inert, excluded from reading and removed on reversal. */
export function RollNumber30({ value, phone = false }: { value: number; phone?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  const enabled = useConsoleMotion30();
  const running = useRef<{ incoming?: Animation; outgoing?: Animation; old?: HTMLElement }>({});
  useLayoutEffect(() => {
    const host = ref.current;
    const before = last.current;
    last.current = value;
    // As it comes, or at rest: nothing to put right. A list brings its numbers by the hundred, and a style written on
    // each made every picture beside them measure the window again (alpha.31).
    const { incoming: was, outgoing: leaves } = running.current;
    if (!host || (before === value && !was && !leaves)) return;
    const current = host.firstElementChild;
    if (!current) return;
    const frames = numberRollFrames30(
      before,
      value,
      // A shared count can live on a row that operates the show. Its real value updates without any roll there.
      !host.closest('[data-show-control], [data-a11y-picture], body.output') &&
        ((enabled && consolePointerMotion30()) || (phone && privatePhoneBadge30(host.ownerDocument))),
    );
    // Where it is drawn now, read only when it rolls: read as each number mounts, it restyled the window each time.
    const observed = frames ? getComputedStyle(current) : null;
    const position = observed ? { transform: observed.transform, opacity: observed.opacity } : null;
    running.current.outgoing?.cancel();
    host.querySelector('[data-roll-old30]')?.remove();
    if (!frames || !position) {
      running.current.incoming?.cancel();
      Object.assign((current as HTMLElement).style, { transform: 'none', opacity: '1' });
      running.current = {};
      return;
    }
    const old = current.cloneNode(true) as HTMLElement;
    old.textContent = before.toLocaleString('en');
    old.setAttribute('aria-hidden', 'true');
    old.dataset['rollOld30'] = '';
    Object.assign(old.style, { position: 'absolute', inset: '0', ...position });
    host.append(old);
    const liveIncoming = running.current.incoming;
    const phoneMotion = phone && privatePhoneBadge30(host.ownerDocument);
    const wasMoving = liveIncoming?.playState === 'running' || liveIncoming?.playState === 'paused';
    if (phoneMotion) liveIncoming?.cancel();
    const incoming = phoneMotion
      ? trackConsoleAnimation30(
          current.animate(wasMoving ? [position, { transform: 'none', opacity: 1 }] : frames, {
            duration: CONSOLE_MOTION30.swap,
            easing: CONSOLE_OUT30,
            fill: 'none',
          }),
        )
      : retargetConsole30(
          current as HTMLElement,
          { transform: 'none', opacity: '1' },
          { duration: CONSOLE_MOTION30.swap, easing: CONSOLE_OUT30 },
          true,
          { transform: String(frames[0]?.['transform']), opacity: '0' },
        );
    const outgoing = old.animate(
      [position, { transform: `translateY(${value > before ? -70 : 70}%)`, opacity: 0 }],
      { duration: CONSOLE_MOTION30.swap, easing: CONSOLE_OUT30 },
    );
    if (incoming) trackConsoleAnimation30(incoming);
    trackConsoleAnimation30(outgoing);
    outgoing.onfinish = () => old.remove();
    outgoing.oncancel = () => old.remove();
    running.current = { ...(incoming ? { incoming } : {}), outgoing, old };
  }, [value, enabled, phone]);
  useLayoutEffect(
    () => () => {
      running.current.incoming?.cancel();
      running.current.outgoing?.cancel();
      running.current.old?.remove();
    },
    [],
  );
  return (
    <span
      ref={ref}
      data-roll-number30=""
      style={{
        position: 'relative',
        display: 'inline-block',
        overflow: 'clip',
        verticalAlign: 'bottom',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span style={{ display: 'block' }}>{value.toLocaleString('en')}</span>
    </span>
  );
}
