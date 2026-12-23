import { phase2DurationOnSelection } from '../../../shared/phase2-transition-registry';
import { CUT, type Transition, type TransitionKind } from '../../../shared/model';
import { TransitionSelect31 } from '../ui/TransitionOptions30';
import { commit, useEditor } from './editor-store';
import { changeSlide, findSlide } from './ops';

/** The transition a choice in the list means: none (what is over it), a cut, or a kind taking as long as the last did. */
export function chosenTransition(choice: string, was: Transition | null): Transition | null {
  if (choice === 'none') return null;
  if (choice === 'cut') return CUT;
  return {
    kind: choice as TransitionKind,
    durationMs: phase2DurationOnSelection(choice, was, was && was.kind !== 'cut' ? was.durationMs : 800),
  };
}

/** How the slide shown comes on: the one choice of it in the tools (its time and pace are in Motion). */
export function SlideTransition({ className }: { className?: string }) {
  const master = useEditor((s) => s.doc?.master?.id === s.slideId);
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  const deck = slide?.deck !== undefined;
  return (
    <TransitionSelect31
      aria-label="How this slide comes in"
      data-testid="motion-transition"
      className={className}
      disabled={!slide || deck || master}
      title={
        deck ? 'This slide keeps the PowerPoint’s own way of coming in. More tools can change it.' : undefined
      }
      value={slide?.transition?.kind ?? 'none'}
      plain={[
        ['none', 'As the presentation'],
        ['cut', 'Cut (at once)'],
      ]}
      onChoose={(v) => {
        const now = useEditor.getState().doc;
        if (now && slide)
          commit(changeSlide(now, slide.id, { transition: chosenTransition(v, slide.transition) }), {
            coalesce: `transition:${slide.id}`,
          });
      }}
    />
  );
}
