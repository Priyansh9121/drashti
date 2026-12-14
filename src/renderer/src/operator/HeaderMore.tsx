import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useNetwork } from '../network/network-store';
import { useStream } from '../stream/stream-store';
import { Button } from '../ui/Button';
import { dialogModalBoundary } from '../ui/Dialog';
import { AlertTriangle, ChevronDown } from '../ui/icons';
import { useScreenSwitches } from './screen-switches-store';

/** Read each existing source independently: a closed popover must not hide an active or warning state. */
function useHeaderControlSummary() {
  const stream = useStream((s) => s.status);
  const network = useNetwork((s) => s.status);
  const switches = useScreenSwitches((s) => s.switches);
  const known = useScreenSwitches((s) => s.known);
  const words: string[] = [];
  let active = 0;
  let attention = false;
  const live = stream?.live.state ?? 'off';
  const recording = stream?.recording.state ?? 'off';
  if (live !== 'off' || recording !== 'off') active++;
  if (live !== 'off') words.push(live === 'live' ? 'Stream: On air' : `Stream: ${live}`);
  if (recording === 'recording') words.push('Rec');
  if (recording === 'starting') words.push('Recording starting');
  if (stream?.recording.warning) {
    words.push(stream.recording.warning);
    attention = true;
  }
  if (stream?.noSound) {
    words.push('No sound');
    attention = true;
  }
  if (live === 'reconnecting') attention = true;
  if (network?.on) {
    active++;
    if (network.state === 'failed') {
      words.push('Phones: Network: not listening');
      attention = true;
    } else
      words.push(
        `Phones: Network on, ${network.connected} ${network.connected === 1 ? 'device' : 'devices'}`,
      );
  }
  if (known) {
    for (const which of ['audience', 'stage'] as const) {
      const name = which === 'audience' ? 'Audience' : 'Stage';
      words.push(`${name} ${switches[which] ? 'on' : 'off'}`);
      if (switches[which]) active++;
      else attention = true;
    }
  }
  return { active, attention, name: ['More controls', ...words].join('. ') };
}

/** Auxiliary Header controls are mounted once and retain their existing action/status bodies. */
export function HeaderMore({ children }: { children: ReactNode }) {
  const summary = useHeaderControlSummary();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  }, []);
  useLayoutEffect(() => {
    if (open)
      panel.current
        ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
        ?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (dialogModalBoundary.hasModal()) return;
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        if (panel.current?.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true });
        setOpen(false);
      }
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || dialogModalBoundary.hasModal()) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [open, close]);
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)
      return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const items = [
      ...(panel.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled)',
      ) ?? []),
    ];
    if (items.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const at = items.findIndex((item) => item === event.target);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (at + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + items.length) %
            items.length;
    items[next]?.focus({ preventScroll: true });
  };
  return (
    <div className="header-more-anchor" ref={root}>
      <Button
        ref={trigger}
        size="md"
        variant="ghost"
        iconEnd={ChevronDown}
        data-testid="header-more"
        aria-label={summary.name}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (open) close();
          else setOpen(true);
        }}
      >
        More
        {summary.active > 0 && (
          <span
            data-testid="header-more-active"
            aria-label={`${summary.active} active ${summary.active === 1 ? 'control' : 'controls'}`}
          >
            {summary.active}
          </span>
        )}
        {summary.attention && (
          <span data-testid="header-more-attention">
            <AlertTriangle size={14} aria-hidden="true" />
          </span>
        )}
      </Button>
      <div
        ref={panel}
        id={panelId}
        role="dialog"
        aria-label="More controls"
        hidden={!open}
        inert={!open}
        className="header-more-panel"
        onKeyDown={keys}
      >
        {children}
      </div>
    </div>
  );
}
