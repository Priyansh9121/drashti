import { moreWords31 } from '../../motion/notices/notice-stack';
import { Button } from '../../ui/buttons/Button';
import { plural } from '../../ui/drawing/text';
import { showHidden31, useNoticePlace } from './notice-place';

/**
 * "2 more", on the edges of the notices that stand behind the newest (motion/notices/notice-stack.css): one press opens them
 * all, by the focus it takes. The keyboard goes past it: every notice's own buttons are there for it, folded or not.
 */
export function NoticeMore31({ waiting }: { waiting: number }) {
  return (
    <div data-stack-pill="" data-targets="">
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

/**
 * "+2", at the foot of Pro Mode's place: so many of its cards are out of sight, and a press brings the next. For the eye
 * and the mouse alone: read out, every card is there, and the keyboard brings each into sight as it comes to it. A press
 * leaves the keyboard where it was, so that Space stays Next.
 */
export function NoticesHidden31() {
  const place = useNoticePlace((s) => s.place);
  const hidden = useNoticePlace((s) => s.hidden);
  if (!place || hidden === 0) return null;
  return (
    <div data-notices-hidden="" data-targets="">
      <Button
        size="xs"
        tabIndex={-1}
        className="rounded-full! px-1! text-2xs! font-bold! tabular-nums"
        data-testid="notices-hidden"
        aria-label={`${plural(hidden, 'more notice')}: show the next`}
        title={`${plural(hidden, 'more notice')}: show the next`}
        onMouseDown={(e) => {
          e.preventDefault();
        }}
        onClick={() => {
          showHidden31(place);
        }}
      >
        {`+${String(hidden)}`}
      </Button>
    </div>
  );
}
