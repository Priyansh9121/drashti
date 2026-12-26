import { type ReactNode, type SubmitEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type AccessView, LOCK_REASON_TEXT, whenText } from '../../../shared/access/access';
import { play31 } from '../motion/answers/answers';
import { CONSOLE_GLIDE30 } from '../motion/console/console-motion';
import { flourish31 } from '../motion/showpieces/showpiece';
import { Button } from '../ui/buttons/Button';
import { CodeBoxes } from '../ui/numbers/CodeBoxes';
import { asTokenLetter, readTyped } from '../ui/numbers/code-figures';
import { Field, TextInput } from '../ui/panels/Field';
import { Mail } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { Loading } from '../ui/panels/States';
import { act, connectAccess, useAccess } from './access-store';
import { letIn, lockMood, lockStep, type LockStep, lockTitle, type LockWay } from './lock-steps';
import { LockCard, LockLink } from './LockCard';

/*
 * The lock screen (Session 54, access by Gmail), before Drashti opens on a computer not let in. One card, one thing at a
 * time (alpha.31): the Gmail, then Request Access (the approver is emailed; the card waits, asks by itself, and opens the
 * token's boxes once it is approved) or I Have a Token (from its email, once). With no answer from the list, or the
 * length of access ended, Try Again. Quit always works. The main process checks everything again and decides; this page
 * shows its view, and lock-steps.ts says which step that is.
 */

/** What the card says first: what came of the last try, or why this computer is not let in, or how to begin. */
function Said({
  view,
  read = false,
}: {
  view: AccessView;
  /** The reason was read already. */ read?: boolean;
}) {
  const { message, reason, endsAt } = view;
  if (message && (!message.field || message.tone === 'success')) {
    const good = message.tone === 'success' || message.tone === 'info';
    return good ? (
      <p role="status" className="text-sm text-pretty text-muted" data-testid="access-message">
        {message.text}
      </p>
    ) : (
      <Notice tone={message.tone} data-testid="access-message">
        {message.text}
      </Notice>
    );
  }
  if (reason === null || read)
    return (
      <p className="text-sm text-pretty text-muted" data-testid="access-reason" data-reason="">
        Ask for access with your Gmail. Once it is approved, a token comes to your email.
      </p>
    );
  return (
    <Notice tone="warning" data-testid="access-reason" data-reason={reason}>
      {reason === 'expired' && endsAt !== null
        ? `${LOCK_REASON_TEXT.expired} It ended on ${whenText(endsAt)}.`
        : LOCK_REASON_TEXT[reason]}
    </Notice>
  );
}

/** A letter on its way. Its ring's light goes round once as the list is asked, and rests. */
function WaitingSign({ asking }: { asking: boolean }) {
  const ring = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    if (asking && ring.current && flourish31())
      play31(ring.current, [{ rotate: '0deg' }, { rotate: '360deg' }], ROUND);
  }, [asking]);
  return (
    <span data-lock-sign="" aria-hidden="true">
      <Mail size={18} />
      <svg ref={ring} viewBox="0 0 44 44">
        <path
          d="M22 1A21 21 0 0 1 40.2 11.5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
const ROUND_MS = 900;
const ROUND: KeyframeAnimationOptions = { duration: ROUND_MS, easing: CONSOLE_GLIDE30 };

export function LockApp() {
  const view = useAccess((s) => s.view);
  const taken = useAccess((s) => s.taken);
  const [way, setWay] = useState<LockWay | null>(null);
  const [typed, setGmail] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const page = useRef<HTMLDivElement>(null);
  const step = view && lockStep(view, way, taken);
  useEffect(() => {
    connectAccess();
  }, []);
  // A token taken is used: should the list not answer after it, the card says so, with Try Again.
  useEffect(() => {
    if (!taken) return;
    return () => {
      setWay(null);
      setToken('');
    };
  }, [taken]);
  // Where the next thing is typed or pressed, as the card comes to hold it; or what is to be read.
  useEffect(() => {
    const inside = page.current;
    const next =
      inside?.querySelector<HTMLElement>('[data-first]') ??
      inside?.closest('[data-lock-card]')?.querySelector<HTMLElement>('h1');
    next?.focus();
  }, [step]);
  if (view === null || step === null) return <main data-lock-ground="" />;
  // Let in, and asked to sign in again (alpha.32): nothing to approve, and Drashti still opens with Not Now.
  const again = view.reason === 'again';
  // The Gmail of a request made before, or the one that signs in again, until another is typed.
  const gmail = typed ?? view.request?.gmail ?? (again ? view.gmail : null) ?? '';
  const busy = view.busy !== null;
  // The list is asked by itself meanwhile: that never takes a field away from under the hand.
  const sent = view.busy === 'requesting' || view.busy === 'redeeming' || taken;
  const { message } = view;
  // While a request waits, how it stands is said where it waits; elsewhere only what went wrong is.
  const news =
    view.request?.status === 'requested' && message?.tone !== 'warning' ? { ...view, message: null } : view;
  const fieldError = (field: 'gmail' | 'token') =>
    message?.field === field && message.tone !== 'success' ? message.text : null;
  const request = async (e: SubmitEvent) => {
    e.preventDefault();
    await act(() => window.drashti.access.request(gmail, name));
    const asked = useAccess.getState().view?.request;
    if (asked?.status === 'requested' && asked.gmail === gmail.trim()) setWay(null);
  };
  const redeem = (e: SubmitEvent) => {
    e.preventDefault();
    // The request it came from is gone once it is used; its Gmail stays in the field.
    setGmail(gmail);
    // What its boxes show, whatever stood between the letters.
    void act(() => window.drashti.access.redeem(gmail, readTyped(token, asTokenLetter)));
  };
  // What the card holds by itself: Back leads there.
  const home = lockStep(view, null, false);
  const back = (
    <Button
      variant="ghost"
      size="lg"
      data-testid="access-back"
      onClick={() => {
        setWay(home === 'token' ? 'gmail' : null);
      }}
    >
      Back
    </Button>
  );
  const haveToken = (
    <Button
      size="lg"
      className="grow"
      data-testid="access-have-token"
      onClick={() => {
        setWay('token');
      }}
    >
      I Have a Token
    </Button>
  );
  const gmailField = (first: boolean) => (
    <Field label="Your Gmail" error={fieldError('gmail')}>
      <TextInput
        type="email"
        autoComplete="email"
        spellCheck={false}
        value={gmail}
        readOnly={sent}
        data-first={first ? '' : undefined}
        data-testid="access-gmail"
        onChange={(e) => {
          setGmail(e.target.value);
        }}
      />
    </Field>
  );
  const holds: Record<LockStep, () => ReactNode> = {
    checking: () => (
      <Loading label="Checking this computer’s access…" immediate className="justify-start px-0" />
    ),
    closed: () => <Said view={view} />,
    opening: () => <p className="text-sm text-muted">Opening Drashti…</p>,
    told: () => (
      <>
        <Said view={view} />
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          busy={busy}
          data-first=""
          data-testid="access-retry"
          onClick={() => void act(() => window.drashti.access.retry())}
        >
          {view.busy === 'checking' ? 'Checking…' : 'Try Again'}
        </Button>
        {view.reason !== 'unknown' && (
          <p className="text-sm text-muted">It also tries again by itself every 15 seconds.</p>
        )}
        <div className="flex flex-wrap gap-2.5">
          <Button
            size="lg"
            className="grow"
            data-testid="access-ask"
            onClick={() => {
              setWay('gmail');
            }}
          >
            Ask for Access
          </Button>
          {haveToken}
        </div>
      </>
    ),
    gmail: () => (
      <>
        <Said view={news} read={way !== null} />
        {/* Drashti checks the Gmail itself and says what is wrong on its field, in its own words: the browser's own check
            of an email field would stop the request unsaid, with its own bubble. */}
        <form
          className="space-y-3"
          data-testid="access-request-form"
          noValidate
          onSubmit={(e) => void request(e)}
        >
          {gmailField(true)}
          {!again && (
            <Field label="Your name (optional)" hint="So the person who approves access knows who asks.">
              <TextInput
                autoComplete="name"
                value={name}
                readOnly={sent}
                data-testid="access-name"
                onChange={(e) => {
                  setName(e.target.value);
                }}
              />
            </Field>
          )}
          <div className="flex flex-wrap gap-2.5 pt-1.5">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="grow"
              busy={busy}
              data-testid="access-request"
            >
              {view.busy === 'requesting' ? 'Asking…' : again ? 'Email Me a Token' : 'Request Access'}
            </Button>
            {home === 'gmail' || home === 'token' ? haveToken : back}
          </div>
        </form>
      </>
    ),
    waiting: () => (
      <>
        <div className="flex items-center gap-3">
          <WaitingSign asking={view.busy === 'asking'} />
          <div className="min-w-0 grow">
            <p className="text-base font-medium wrap-anywhere">{view.request?.gmail}</p>
            <p className="text-sm text-muted">
              {message?.tone === 'success' ? 'Asked just now' : 'Asks again by itself every 30 seconds'}
            </p>
          </div>
          <LockLink
            aria-label="Change the Gmail"
            data-testid="access-ask"
            onClick={() => {
              setWay('gmail');
            }}
          >
            Change
          </LockLink>
        </div>
        {message?.tone === 'warning' ? (
          <Said view={view} read />
        ) : (
          <p role="status" className="text-sm text-pretty" data-testid="access-message">
            {message?.text ?? 'Waiting for the person who approves access.'}
          </p>
        )}
        <div className="flex flex-wrap gap-2.5">
          <Button
            size="lg"
            className="grow"
            busy={busy}
            data-testid="access-check-request"
            onClick={() => void act(() => window.drashti.access.status())}
          >
            {view.busy === 'asking' ? 'Asking…' : 'Check Again'}
          </Button>
          {haveToken}
        </div>
      </>
    ),
    token: () => (
      <>
        {view.request?.status === 'approved' && message?.tone === 'success' ? (
          <p role="status" className="text-sm text-muted" data-testid="access-message">
            Approved. Your token is in your email.
          </p>
        ) : (
          news.message && !news.message.field && <Said view={news} read />
        )}
        <form
          className="space-y-3"
          data-lock-taken={taken ? '' : undefined}
          data-testid="access-token-form"
          noValidate
          onSubmit={redeem}
        >
          {gmailField(gmail === '')}
          <Field
            label="Token"
            hint={
              taken
                ? 'Taken: it is used now.'
                : fieldError('token')
                  ? undefined
                  : 'From your email: 28 letters and digits. It works once, on this computer.'
            }
            error={fieldError('token')}
          >
            <CodeBoxes
              boxes={7}
              size={4}
              reads={asTokenLetter}
              value={token}
              onChange={setToken}
              state={taken ? 'taken' : view.busy === 'redeeming' ? 'waiting' : 'typing'}
              swells="shown"
              data-first={gmail === '' ? undefined : ''}
              data-testid="access-token"
              className="h-12"
            />
          </Field>
          {taken ? (
            <div className="pt-1.5">
              <p role="status" className="flex h-10 items-center justify-center font-medium">
                {letIn(view) ? 'Opening Drashti…' : 'Checking this computer’s access…'}
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5 pt-1.5">
              {back}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="grow"
                busy={busy}
                data-testid="access-redeem"
              >
                {view.busy === 'redeeming' ? 'Letting it in…' : 'Let This Computer In'}
              </Button>
            </div>
          )}
        </form>
      </>
    ),
  };
  return (
    <LockCard
      title={lockTitle(view, step, taken, way !== null)}
      mood={lockMood(view)}
      step={step}
      opens={letIn(view)}
      data-testid="access-lock"
      data-phase={view.phase}
      data-step={step}
      foot={
        <>
          <LockLink data-testid="access-quit" onClick={() => void window.drashti.access.quit()}>
            Quit Drashti
          </LockLink>
          <span className="text-sm text-faint" data-testid="access-version">
            Drashti {view.version}
          </span>
        </>
      }
    >
      <div ref={page} className="space-y-4">
        {holds[step]()}
        {again && !taken && (
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            disabled={sent}
            data-testid="access-not-now"
            onClick={() => void act(() => window.drashti.access.notNow())}
          >
            Not Now, Open Drashti
          </Button>
        )}
      </div>
    </LockCard>
  );
}
