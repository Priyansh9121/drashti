import { useEffect, useState } from 'react';
import { Badge } from '../ui/Badge';
import { RollNumber30 } from '../ui/RollNumber30';
import { UnreadBadge30 } from '../ui/UnreadBadge30';
import { consolePointerMotion30 } from '../ui/use-console-motion30';
import './unread-envelope.css';

/** How long it stands open once read. */
const READ_MS = 900;

/**
 * The chat's mark on its section (alpha.31; the owner's recording of 25 Dec): an envelope with how many are unread. Read,
 * it opens as its number goes down to none, and then it is gone.
 */
export function useUnreadMark(count: number): { count: number; read: boolean } | null {
  const [was, setWas] = useState(count);
  const [read, setRead] = useState(false);
  if (was !== count) {
    setWas(count);
    setRead(count === 0 && consolePointerMotion30());
  }
  useEffect(() => {
    if (!read) return;
    const gone = window.setTimeout(() => setRead(false), READ_MS);
    return () => window.clearTimeout(gone);
  }, [read]);
  return count === 0 && !read ? null : { count, read };
}

export function UnreadEnvelope({
  count,
  read,
  words,
}: {
  count: number;
  read: boolean;
  words: string | undefined;
}) {
  return (
    <UnreadBadge30 count={count}>
      <Badge tone="info" className="ml-1" data-testid="chat-unread" data-read={read ? '' : undefined}>
        <span aria-hidden="true" className="flex items-center gap-1">
          <svg data-envelope="" viewBox="0 0 16 16" width="14" height="14">
            <path d="M1.75 5.5H14.25V13.5H1.75Z" />
            <path data-letter="" d="M4 6H12V12H4ZM6 8H10M6 10H9" />
            <path d="M1.75 5.5L8 10.25L14.25 5.5V13.5H1.75Z" />
            <path data-flap="" d="M1.75 5.5H14.25L8 10.25Z" />
          </svg>
          <span>
            <RollNumber30 value={Math.min(99, count)} />
            {count > 99 ? '+' : null}
          </span>
        </span>
        {words !== undefined && <span className="sr-only">{`, ${words}`}</span>}
      </Badge>
    </UnreadBadge30>
  );
}
