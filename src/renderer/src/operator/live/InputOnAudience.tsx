import { useEngine } from '../../engine/engine-store';
import { Button } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { Video } from '../../ui/drawing/icons';
import { Truncate } from '../../ui/lists/Truncate';
import { toggleInputOnAudience, useChosenInput } from '../../video-inputs/video-inputs-store';

/*
 * The video input on the audience in one press (Session 55), under LIVE: the chosen video input (the Stage screen
 * panel's Video input; at the mandir the video mixer's programme output) up as the audience's background, the slide
 * staying over it; pressed again, it comes off and what the computer showed comes back. It says whether it is up
 * (pressed). The stage never follows it: the stage screens show their own layout, or with Stage off the audience
 * picture. Shown only on a computer with a video input in Media.
 */

/** Its icon alone below 700 px tall, centred, a 32 px target (LIVE's block, compact). */
const COMPACT_BUTTON =
  '[@media(max-height:699px)]:w-8 [@media(max-height:699px)]:justify-center [@media(max-height:699px)]:px-0';
export function InputOnAudience({
  className = 'px-3 pt-2',
  compact = false,
  give,
}: {
  className?: string;
  /** The LIVE block's spacing slot its top is (LiveColumn.tsx GIVE_SLOTS), in the block: its className gives by it. */
  give?: string;
  /**
   * Below 700 px tall its icon alone, in the levels' row (alpha.28, ui29 P4e, the owner's "Yes, both" of 11 Dec): LIVE's
   * block keeps its whole picture and still stands in CI's 1024 × 645 with a video input chosen. Its words are said and
   * in its tooltip, as Simple Mode's Record's are (stream/RecordButton.tsx).
   */
  compact?: boolean;
}) {
  const input = useChosenInput();
  const up = useEngine((s) => {
    const bg = s.state?.layers.background;
    return input !== null && bg?.kind === 'input' && bg.inputId === input.id;
  });
  if (!input) return null;
  const words = `${input.name} on the audience`;
  return (
    <div className={className} data-live-give={give}>
      <Button
        size="sm"
        icon={Video}
        variant={up ? 'live' : 'secondary'}
        aria-pressed={up}
        // A show control (alpha.24, QA24-UIMOTION-SKIP): the audience's background changes at once, and in Simple
        // Mode, under Audio, no fold's copy or glide ever reaches it.
        instant
        data-testid="input-on-audience"
        data-input-id={input.id}
        className={cx('w-full justify-start', compact && COMPACT_BUTTON)}
        title={compact ? words : undefined}
        onClick={() => {
          // What goes wrong is said in the notice line, as for every command (operator/actions.ts).
          void toggleInputOnAudience(input.id);
        }}
      >
        {/* One line, however long the input's name is, so that LIVE's keys never move for it; whole on hover. */}
        <Truncate
          text={words}
          systemTip={!compact}
          className={compact ? '[@media(max-height:699px)]:sr-only' : undefined}
        />
      </Button>
    </div>
  );
}
