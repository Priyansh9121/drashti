import { moreWords31 } from '../../motion/notices/notice-stack';
import { Button } from '../../ui/buttons/Button';

/**
 * "2 more", on the edges of the notices that stand behind the newest (motion/notices/notice-stack.css): one press opens them
 * all, by the focus it takes. The keyboard goes past it: every notice's own buttons are there for it, folded or not.
 */
export function NoticeMore31({ waiting }: { waiting: number }) {
  return (
    <div data-stack-pill31="" data-targets31="">
      <Button
        size="xs"
        tabIndex={-1}
        className="pointer-events-auto rounded-full! px-2.5! font-bold!"
        data-testid="notices-more"
      >
        {moreWords31(waiting)}
      </Button>
    </div>
  );
}
