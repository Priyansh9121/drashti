import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { flyPlane } from '../../motion/showpieces/send-off';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { Button, type ButtonProps } from './Button';
import { Check, Send } from '../drawing/icons';
import './send-button.css';

/*
 * The key that sends (alpha.31; the owner's recording of 25 Dec): its plane flies off, "Sent" with a tick stands in its
 * place, and after a moment it is a Send again. It says Sent only for what truly went.
 */
type Says = 'send' | 'sending' | 'sent';
/** How long "Sent" stands; and an answer that takes no longer than this is not said to be on its way. */
const SENT_MS = 1700;
const AT_ONCE_MS = 150;

export interface Sending {
  key: RefObject<HTMLButtonElement | null>;
  says: Says;
  /** Sends, by the key or by Enter; true once it went. `lands`: what was sent, as this window shows it. */
  send: (how: () => Promise<boolean>, lands?: () => Element | null) => Promise<boolean>;
}
export function useSending(): Sending {
  const key = useRef<HTMLButtonElement>(null);
  const [says, setSays] = useState<Says>('send');
  const back = useRef(0);
  useEffect(() => () => window.clearTimeout(back.current), []);
  const send: Sending['send'] = async (how, lands) => {
    // Its words change; the key, and what stands beside it, keep their places.
    if (key.current) key.current.style.minWidth = getComputedStyle(key.current).width;
    window.clearTimeout(back.current);
    const slow = window.setTimeout(() => setSays('sending'), AT_ONCE_MS);
    const went = await how().catch(() => false);
    window.clearTimeout(slow);
    setSays(went ? 'sent' : 'send');
    if (went) back.current = window.setTimeout(() => setSays('send'), SENT_MS);
    if (flourish31())
      // What was sent is on the page by then.
      requestAnimationFrame(() => {
        if (key.current) flyPlane(key.current, went ? (lands?.() ?? null) : null, went);
      });
    return went;
  };
  return { key, says, send };
}

/** `more`: there is more to send already, and the key is a Send again at once. */
export function SendButton({
  sending: { key, says },
  more = false,
  children,
  ...props
}: Omit<ButtonProps, 'icon' | 'ref' | 'children'> & { sending: Sending; more?: boolean; children: string }) {
  const now = says === 'sent' && more ? 'send' : says;
  return (
    <Button {...props} ref={key} icon={now === 'sent' ? Check : Send} data-send={now}>
      {now === 'send' ? children : now === 'sending' ? 'Sending…' : 'Sent'}
    </Button>
  );
}
