import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BYE_TEXT,
  type ByeReason,
  DEVICE_KIND_LABEL,
  type DeviceKind,
} from '../../../../shared/phones/network';
import { Mark } from '../../ui/drawing/Mark';
import { Button } from '../../ui/buttons/Button';
import { asFigure, readTyped } from '../../ui/numbers/code-figures';
import { CodeBoxes } from '../../ui/numbers/CodeBoxes';
import { Notice } from '../../ui/dialogs/Notice';
import { api, current, keepPairing, PAGE_OF } from '../device';
import { PhoneProblem } from '../PhoneStates';
import { byeReason } from './bye-reason';

/*
 * Pairing a phone, tablet or browser: the code the operator's window shows
 * (typed, or carried in the QR code's #fragment, which never reaches a
 * server) for this device's own token. Then on to the device's page.
 */

const why = (): ByeReason | null => byeReason(new URLSearchParams(location.search).get('why'));

/** The code in the address (#c=123456), taken out of it at once. */
function codeFromAddress(): string | null {
  const match = /^#c=(\d{6})$/u.exec(location.hash);
  if (!match?.[1]) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return match[1];
}

/** Read once, as the page opens. */
const FROM_QR = codeFromAddress();

/**
 * How to pair, before the field (alpha.28 UI pass, audit 6 P9: under the button, one paragraph, a new volunteer read
 * it only after trying): three steps, numbered.
 */
const STEPS = [
  'Ask the operator for a code: in Drashti, Phones, then Pair a device.',
  'Type its six numbers here. A code works once, for two minutes.',
  'Keep this phone on the same Wi-Fi as the computer running Drashti.',
] as const;

function PairSteps() {
  return (
    <ol className="space-y-2 text-base text-fg" data-testid="pair-steps">
      {STEPS.map((step, i) => (
        <li key={step} className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-7 shrink-0 place-items-center rounded-full bg-next/16 font-semibold text-next-fg"
          >
            {i + 1}
          </span>
          <span className="min-w-0 flex-1 pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** What went wrong, with its icon as well as its colour (audit 6 P11), announced at once. */
export function PairProblem({ problem }: { problem: string }) {
  return (
    <PhoneProblem tone="danger" alert>
      {problem}
    </PhoneProblem>
  );
}

/** Paired: said in the success tone, with its tick (audit 6 P8), while the device's own page opens. */
export function PairDone({ done }: { done: { name: string; kind: DeviceKind } }) {
  return (
    <Notice tone="success">
      Paired as {DEVICE_KIND_LABEL[done.kind]} “{done.name}”. Opening…
    </Notice>
  );
}

export function PairPage() {
  const [code, setCode] = useState(FROM_QR ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; kind: DeviceKind } | null>(null);
  const reason = why();
  const input = useRef<HTMLInputElement>(null),
    pairing = useRef(false);
  const [retry, setRetry] = useState(0);
  useLayoutEffect(() => {
    if (retry > 0) {
      input.current?.focus();
      input.current?.closest('form')?.scrollIntoView({ block: 'nearest' });
    }
  }, [retry]);

  const pair = async (digits: string) => {
    if (pairing.current || done) return;
    if (digits.length !== 6) {
      setProblem('Type the six numbers Drashti shows.');
      setRetry((n) => n + 1);
      return;
    }
    pairing.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const r = await api<{ token: string; device: { name: string; kind: DeviceKind } }>('/api/v1/pair', {
        method: 'POST',
        body: { code: digits },
      });
      if (!r.ok) {
        setProblem(r.message);
        if (r.status === 400 || r.status === 403) setCode('');
        setRetry((n) => n + 1);
        return;
      }
      keepPairing({ token: r.token, name: r.device.name, kind: r.device.kind });
      setDone(r.device);
      // Scanned, nothing was typed: on at once. Typed, once its boxes have run together into the tick.
      if (FROM_QR) location.replace(PAGE_OF[r.device.kind]);
    } finally {
      pairing.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    if (FROM_QR) {
      void Promise.resolve(FROM_QR).then(pair);
      return;
    }
    // Already paired: straight to this device's page, if Drashti still knows it.
    const known = current();
    if (known && !reason)
      void api<{ device: { kind: DeviceKind } }>('/api/v1/me').then((r) => {
        if (r.ok) location.replace(PAGE_OF[r.device.kind]);
        else if (r.status === 503) setProblem(r.message);
      });
    else if (!known && !reason)
      void api('/api/v1/me').then((r) => {
        if (!r.ok && r.status === 503) setProblem(r.message);
      });
    // Once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col gap-6 px-5 py-8" data-testid="pair-page">
      <header className="space-y-1">
        <p className="flex items-center gap-2.5 text-base font-bold tracking-wide text-muted">
          <Mark size={28} />
          Drashti
        </p>
        <h1 className="text-2xl font-bold text-fg">Pair this device</h1>
      </header>
      {reason && <Notice tone="warning">{BYE_TEXT[reason]}</Notice>}
      {done && FROM_QR ? (
        <PairDone done={done} />
      ) : (
        <>
          <PairSteps />
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void pair(code);
            }}
          >
            <label className="block space-y-2">
              <span className="block text-base text-fg">The code Drashti shows</span>
              <CodeBoxes
                ref={input}
                boxes={6}
                reads={asFigure}
                value={code}
                onChange={(typed) => {
                  const digits = readTyped(typed, asFigure);
                  setCode(digits);
                  if (digits.length === 6 && digits !== code) void pair(digits);
                }}
                state={done ? 'taken' : busy ? 'waiting' : 'typing'}
                onTaken={() => {
                  if (done) location.replace(PAGE_OF[done.kind]);
                }}
                invalid={problem !== null}
                refused={retry}
                autoComplete="one-time-code"
                data-testid="pair-code"
                className="h-16 text-3xl"
              />
            </label>
            {problem && <PairProblem problem={problem} />}
            {done ? (
              <PairDone done={done} />
            ) : (
              <Button type="submit" variant="primary" size="xl" busy={busy} className="w-full">
                {busy ? 'Pairing…' : 'Pair'}
              </Button>
            )}
          </form>
        </>
      )}
    </main>
  );
}
