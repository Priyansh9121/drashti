import { useCallback, useState } from 'react';
import type { ComponentProps, SyntheticEvent } from 'react';
import { BIG_MOMENTS_30, isBigMoment30 } from '../../../../shared/wallpapers/big-moments';
import { HALL_MOVES, HALL_MOVES_NAME, isHallMove } from '../../../../shared/slides/hall-moves';
import { TRANSITION_KINDS, TRANSITION_NAMES } from '../../../../shared/slides/model';
import { CHIP_MOVES, WORD_MOVES31 } from '../../../../shared/slides/transition-registry';
import { chunk31 } from '../chunk';
import { Select } from '../panels/Field';

const GROUPS = [
  { name: HALL_MOVES_NAME, moves: HALL_MOVES },
  { name: 'Big moments', moves: BIG_MOMENTS_30 },
] as const;

/** The same stored choices in every existing picker, with the owner's changes of the whole slide together. */
export function TransitionOptions30({ repeat = false }: { repeat?: boolean }) {
  const kinds = repeat
    ? ['dissolve' as const, ...TRANSITION_KINDS.filter((kind) => kind !== 'dissolve')]
    : TRANSITION_KINDS.filter((kind) => kind !== 'cut');
  return (
    <>
      {kinds
        .filter((kind) => !GROUPS.some(({ moves }) => moves.some((item) => item.kind === kind)))
        .map((kind) => (
          <option key={kind} value={kind}>
            {TRANSITION_NAMES[kind]}
          </option>
        ))}
      {GROUPS.map(({ name, moves }) => (
        <optgroup key={name} label={name}>
          {moves.map((item) => (
            <option key={item.kind} value={item.kind}>
              {item.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

const BOLDEST: Partial<Record<string, string>> = {
  whirlwind:
    'The boldest change: the slide breaks into pieces. Not for a slide with a murti or a saint’s photo.',
  universes:
    'The longest change: the slide flies off into space, and the next comes from afar past other worlds. Not for a slide with a murti or a saint’s photo.',
};
/** What a volunteer should know before choosing a change; null when its picture says it all. */
export function transitionNote31(kind: string): string | null {
  if (isBigMoment30(kind))
    return `${BOLDEST[kind] ?? 'Big moments are calm changes.'} Reduced motion and screens that cannot draw them smoothly use Fade.`;
  if (isHallMove(kind))
    return 'The whole slide changes, its picture too. LIVE shows a Fade meanwhile. With reduced motion, or on a slow computer, it is a Fade.';
  if (kind === 'words') return 'For titles and announcements: a kirtan’s slides play it as Line cascade.';
  if (kind === 'curved-reveal')
    return 'The next slide comes up from below behind a curve, its picture too. With reduced motion, or on a slow computer, it is a Fade.';
  if ((CHIP_MOVES as readonly string[]).includes(kind))
    return 'It moves the words; pictures always fade. LIVE shows a Fade meanwhile. With reduced motion, or on a slow computer, it is a Fade.';
  return (WORD_MOVES31 as readonly string[]).includes(kind)
    ? 'It moves the words; pictures always fade. With reduced motion, or on a slow computer, it is a Fade.'
    : null;
}

const slideChanges = chunk31(() => import('../../editor/tools/TransitionGallery'));
/** The keys that open a list, on a Mac and on Windows. */
const OPENS = ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'];

/**
 * A slide change's list, which opens as a gallery (alpha.31): the list is still the control, so a screen reader's own
 * press, a typed letter and a gallery that could not be loaded all work as before.
 */
export function TransitionSelect31({
  plain = [],
  repeat = false,
  onChoose,
  ...props
}: Omit<ComponentProps<typeof Select>, 'children' | 'onChange' | 'value'> & {
  value: string;
  /** The choices before the changes: the presentation's own, a cut. */
  plain?: readonly (readonly [value: string, name: string])[];
  repeat?: boolean;
  onChoose: (value: string) => void;
}) {
  /** While it is open: what the change is for, in the control's own words. */
  const [open, setOpen] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const failed = useCallback(() => {
    setOpen(null);
    setBroken(true);
  }, []);
  const gallery = slideChanges.useCode(open !== null, failed);
  const show = (e: SyntheticEvent<HTMLSelectElement>) => {
    if (broken) return;
    e.preventDefault();
    const list = e.currentTarget;
    list.focus();
    setOpen(list.ariaLabel ?? list.labels[0]?.textContent ?? 'Slide change');
  };
  return (
    <>
      <Select
        {...props}
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        onMouseDown={(e) => {
          if (e.button === 0) show(e);
        }}
        onKeyDown={(e) => {
          if (OPENS.includes(e.key) && !e.metaKey && !e.ctrlKey) show(e);
        }}
        onChange={(e) => {
          onChoose(e.target.value);
        }}
      >
        {plain.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
        <TransitionOptions30 repeat={repeat} />
      </Select>
      {open !== null && gallery && (
        <gallery.TransitionGallery31
          label={open}
          value={props.value}
          plain={repeat ? [['cut', TRANSITION_NAMES.cut]] : plain}
          onChoose={(value) => {
            // The one it has already is no change to save or undo, as in the list.
            if (value !== props.value) onChoose(value);
          }}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
