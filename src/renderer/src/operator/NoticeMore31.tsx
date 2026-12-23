import { useSyncExternalStore } from 'react';
import { moreWords31 } from '../motion/notice-stack31';
import type { NoticeStack31 } from '../motion/notice-stack31';
import { Button } from '../ui/Button';

/**
 * "2 more", on the edges of the notices that stand behind the newest (motion/notice-stack31.ts): one press opens them all.
 * It is for the hand alone. The keyboard and a screen reader find every notice's own buttons, folded or not.
 */
export function NoticeMore31({ stack }: { stack: NoticeStack31 }) {
  const waiting = useSyncExternalStore(stack.subscribe, stack.waiting, () => 0);
  if (waiting === 0) return null;
  return (
    <div data-stack-pill31="" data-targets31="" aria-hidden="true">
      <Button
        size="xs"
        tabIndex={-1}
        className="pointer-events-auto rounded-full! px-2.5! font-bold!"
        onClick={stack.openAll}
        data-testid="notices-more"
      >
        {moreWords31(waiting)}
      </Button>
    </div>
  );
}
