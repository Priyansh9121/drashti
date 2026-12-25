import { useEffect, useMemo, useState } from 'react';
import { keyText } from '../../../../shared/controls/keymap';
import { parseLyrics } from '../../../../shared/words/lyrics';
import { Button } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { KeepChangesDialog } from '../../ui/dialogs/KeepChanges';
import { Field, Textarea, TextInput } from '../../ui/panels/Field';
import { MoreAbout } from '../../ui/panels/MoreAbout';
import { Notice } from '../../ui/dialogs/Notice';
import { plural } from '../../ui/drawing/text';
import { closeWords, makeSlides, useWords } from './words-store';

/** How many groups and slides the words make, as the operator types. */
function Count({ text }: { text: string }) {
  const parsed = useMemo(() => parseLyrics(text, undefined, true), [text]);
  const slides = parsed.groups.reduce((n, g) => n + g.slides.length, parsed.droppedSlides);
  return (
    <span data-testid="words-count">
      {plural(parsed.groups.length, 'group')} · {plural(slides, 'slide')}
      {parsed.repeats ? ' · sung in the order written' : ''}
    </span>
  );
}

/**
 * The words window: a new presentation from words. [Verse 1] lines start groups, blank lines split slides.
 */
export function WordsEditor({ platform }: { platform: string }) {
  const { open, text, name, saving, problem } = useWords();
  const [asking, setAsking] = useState(false);
  // A question left from a window closed some other way never shows on the next one.
  const [askedFor, setAskedFor] = useState(open);
  if (askedFor !== open) {
    setAskedFor(open);
    setAsking(false);
  }
  const dirty = open && (text !== '' || name.trim() !== '');
  // Quitting asks first: main is told, and told again once the question is gone with the words kept, as a quit may wait
  // for its answer.
  useEffect(() => {
    void window.drashti.words.dirty(dirty);
  }, [dirty]);
  const stays = dirty && !asking && !saving;
  useEffect(() => {
    if (stays) void window.drashti.words.dirty(true);
  }, [stays]);
  useEffect(
    () =>
      window.drashti.words.onAskClose(() => {
        setAsking(true);
      }),
    [],
  );
  // Gone with the page (Simple Mode, a window that stopped working): nobody is there to ask, so no quit waits for it.
  useEffect(
    () => () => {
      void window.drashti.words.dirty(false);
    },
    [],
  );
  if (!open) return null;
  // Its key as this computer writes it: ⌘↩ on a Mac, Ctrl+Enter on Windows (alpha.24, keyplat R5).
  const saveKey = keyText('Mod+Enter', platform);
  /** Close, Esc and Cancel: asking first when a name or words typed would be lost. */
  const requestClose = () => {
    if (dirty) setAsking(true);
    else closeWords();
  };
  return (
    <Dialog
      title="New presentation"
      size="lg"
      onClose={requestClose}
      closeLabel="Cancel"
      closeButton={false}
      testId="words-editor"
      bodyClassName="flex min-h-0 flex-col gap-3"
      footer={
        <>
          <span className="mr-auto text-xs text-muted">
            <Count text={text} />
          </span>
          <Button onClick={requestClose}>Cancel</Button>
          <Button variant="primary" kbd={saveKey} busy={saving} onClick={() => void makeSlides()}>
            Make slides
          </Button>
        </>
      }
    >
      <Field label="Name">
        <TextInput
          placeholder="For example the kirtan’s first line"
          value={name}
          maxLength={200}
          autoFocus
          onChange={(e) => {
            useWords.setState({ name: e.target.value });
          }}
        />
      </Field>
      <div className="space-y-1">
        <p className="text-sm text-pretty text-muted">
          A blank line starts a new slide. A name in square brackets, such as [Verse 1], starts a group.
        </p>
        <MoreAbout label="More about groups and slides">
          <p>A group’s name again, with nothing under it, repeats that group.</p>
        </MoreAbout>
      </div>
      <Field label="Words" className="min-h-0 flex-1">
        <Textarea
          data-testid="words-text"
          value={text}
          spellCheck={false}
          onChange={(e) => {
            useWords.setState({ text: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (platform === 'darwin' ? e.metaKey : e.ctrlKey)) {
              e.preventDefault();
              void makeSlides();
            }
          }}
          className="min-h-[45vh] flex-1 resize-none text-base leading-relaxed"
        />
      </Field>
      {problem && <Notice tone="danger">{problem}</Notice>}
      {asking && (
        <KeepChangesDialog
          name="the new presentation"
          lost="The new presentation is not made yet."
          saving={saving}
          onKeepEditing={() => {
            setAsking(false);
          }}
          onSave={() => {
            setAsking(false);
            void makeSlides();
          }}
          onThrowAway={() => {
            setAsking(false);
            closeWords();
          }}
        />
      )}
    </Dialog>
  );
}
