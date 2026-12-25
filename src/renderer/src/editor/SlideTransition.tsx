import { useCallback, useState } from 'react';
import { chunk31 } from '../ui/chunk';
import { Sparkles } from '../ui/drawing/icons';
import { TransitionSelect31 } from '../ui/movement/TransitionOptions';
import { commit, sayDone, useEditor } from './editor-store';
import { findSlide, mapSlide } from './ops';
import { Tool } from './tools/RibbonParts';
import { changeOf, chosenTransition, plainFor, withChange } from './tools/slide-changes';

const slideChanges = chunk31(() => import('./tools/SlideChanges'));

/** How the slide shown comes on: the one choice of it in the tools (its time and pace are in Motion). */
export function SlideTransition({ className }: { className?: string }) {
  const master = useEditor((s) => s.doc?.master?.id === s.slideId);
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  const was = slide ? changeOf(slide) : null;
  return (
    <TransitionSelect31
      aria-label="How this slide comes in"
      data-testid="motion-transition"
      className={className}
      disabled={!slide || master}
      value={was?.kind ?? 'none'}
      plain={plainFor(slide)}
      onChoose={(v) => {
        const now = useEditor.getState().doc;
        if (now && slide)
          commit(
            mapSlide(now, slide.id, (each) => withChange(each, chosenTransition(v, was))),
            { coalesce: `transition:${slide.id}` },
          );
      }}
    />
  );
}

/** Slide changes…, in the row always in sight: the list, for the slide shown or for all of them. */
export function SlideChangesKey({ disabled = false }: { disabled?: boolean }) {
  const doc = useEditor((s) => s.doc);
  const slide = useEditor((s) =>
    s.doc && s.doc.master?.id !== s.slideId ? findSlide(s.doc, s.slideId) : undefined,
  );
  const [open, setOpen] = useState(false);
  const list = slideChanges.useCode(
    open,
    useCallback(() => {
      setOpen(false);
    }, []),
  );
  if (!doc || !slide) return null;
  return (
    <>
      <Tool
        big
        icon={Sparkles}
        testId="slide-changes"
        aria-haspopup="dialog"
        title="How it comes in on the screens"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Slide changes…
      </Tool>
      {open && list && (
        <list.SlideChanges
          doc={doc}
          slide={slide}
          onChange={(change, said) => {
            const { doc: now } = useEditor.getState();
            if (!now) return;
            commit(change(now));
            if (useEditor.getState().doc !== now) sayDone(`${said}.`);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
