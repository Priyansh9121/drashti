import { useEffect, useState } from 'react';
import {
  CAPTION_WORD_LANGUAGE_NAMES,
  checkCaptionWord,
  type CaptionWord,
} from '../../../shared/captions/caption-words';
import { cleanPhraseKey } from '../../../shared/caption-clean/key';
import {
  CAPTION_CLEAN_WORDS_PER_LANGUAGE,
  type CaptionCleanResult,
  type CaptionCleanView,
} from '../../../shared/caption-clean/words';
import { SPEECH_LANGUAGES, type SpeechLanguage } from '../../../shared/captions/speech';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { Field, Select, TextInput } from '../ui/panels/Field';
import { emptyOnceKept } from '../ui/dialogs/kept-draft';
import { Notice } from '../ui/dialogs/Notice';
import { Toggle } from '../ui/buttons/Toggle';
import { TrashButton } from '../ui/buttons/TrashButton';
import { captionCleanListText, captionCleanOwnText, hiddenWordName } from './caption-clean-text';
import { MoreAbout } from '../ui/panels/MoreAbout';

/*
 * Per-language words left out of video caption files. The operator's existing private lists and CSV import/export
 * are retained independently of CaptionAI. Words stay hidden each time the dialog opens until explicitly shown.
 */

/**
 * A word's Remove in the list (its name as shown: the word, or "Hidden word 2"): taken out at once, kept at once, so a
 * double click takes out that word only (ui/buttons/TrashButton.tsx: the review of QA24-ROWDEL-2, SHOULD-1).
 */
export function CleanWordRemove({ shown, onRemove }: { shown: string; onRemove: () => void }) {
  return <TrashButton label={`Remove ${shown}`} onPress={onRemove} />;
}

/** A word's own language for the letters (Sanskrit in Gujarati letters, as the screens show it). */
const LANG_TAG: Record<SpeechLanguage, string> = { gu: 'gu', hi: 'hi', sa: 'sa-Gujr', en: 'en' };

const isView = (v: unknown): v is CaptionCleanView =>
  typeof v === 'object' && v !== null && Array.isArray((v as { words?: unknown }).words);
const isResult = (v: unknown): v is CaptionCleanResult =>
  typeof v === 'object' && v !== null && isView((v as { view?: unknown }).view);

export function CaptionCleanDialog({
  listening,
  onClose,
}: {
  listening: SpeechLanguage | 'auto';
  onClose: () => void;
}) {
  const [view, setView] = useState<CaptionCleanView | null>(null);
  const [language, setLanguage] = useState<SpeechLanguage>(listening === 'auto' ? 'gu' : listening);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; message: string } | null>(null);
  // Off each time the dialog opens: the admin's words show only when asked for.
  const [showWords, setShowWords] = useState(false);

  useEffect(() => {
    void window.drashti.captionClean.view().then((v) => {
      if (isView(v)) setView(v);
    });
  }, []);

  const take = (pending: Promise<unknown>): void => {
    void pending.then((result) => {
      if (!isResult(result)) return;
      setView(result.view);
      setSaid(result.message === null ? null : { ok: result.ok, message: result.message });
    });
  };
  const save = (words: CaptionWord[]): void => {
    take(window.drashti.captionClean.set(words));
  };

  const all = view?.words ?? [];
  const mine = all.filter((w) => w.language === language);
  const name = CAPTION_WORD_LANGUAGE_NAMES[language];

  const add = () => {
    const checked = checkCaptionWord(typed);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    const key = cleanPhraseKey(checked.word);
    if (mine.some((w) => cleanPhraseKey(w.word) === key)) {
      setError(`That word is in the ${name} list already.`);
      return;
    }
    if (mine.length >= CAPTION_CLEAN_WORDS_PER_LANGUAGE) {
      setError(`The ${name} list is full: it keeps 200 words at most.`);
      return;
    }
    setError(null);
    // Kept as typed until the answer says the list was kept (pairsafe27 SHOULD-3).
    const pending = window.drashti.captionClean.set([...all, { language, word: checked.word }]);
    take(pending);
    void emptyOnceKept(pending, typed, (r) => isResult(r) && r.ok, setTyped);
  };

  return (
    <Dialog
      title="Words left out of captions"
      size="md"
      onClose={onClose}
      closeLabel="Close words left out"
      testId="caption-clean-dialog"
      footer={
        <>
          <Button
            data-testid="caption-clean-import"
            onClick={() => {
              take(window.drashti.captionClean.importFile());
            }}
          >
            Import…
          </Button>
          <Button
            data-testid="caption-clean-export"
            disabled={all.length === 0}
            onClick={() => {
              take(window.drashti.captionClean.exportFile());
            }}
          >
            Export…
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Words on Drashti’s list, and on yours, never show in a video’s captions: on the screens, the stream
          or its recording.
        </p>
        {view && (
          <p className="text-sm text-muted" data-testid="caption-clean-own">
            {captionCleanOwnText(view.own)}
          </p>
        )}
        <p className="text-sm text-muted">Add any other words to leave out. </p>
        <MoreAbout label="How a word is matched">
          <p>
            Only the whole word is left out: a longer word that holds it still shows. Add each ending too.
          </p>
          <p>
            It may be in Gujarati, Devanagari or Latin letters, with or without a nukta, in capitals or not.
          </p>
        </MoreAbout>
        <Field label="Language">
          <Select
            data-testid="caption-clean-language"
            className="w-full"
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value as SpeechLanguage);
              setError(null);
            }}
          >
            {SPEECH_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {CAPTION_WORD_LANGUAGE_NAMES[l]}
              </option>
            ))}
          </Select>
        </Field>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Field label="Word to leave out" error={error} className="flex-1">
            <TextInput
              data-testid="caption-clean-new"
              className="w-full"
              lang={LANG_TAG[language]}
              value={typed}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => {
                setTyped(e.target.value);
                setError(null);
              }}
            />
          </Field>
          <Button type="submit" data-testid="caption-clean-add">
            Add
          </Button>
        </form>
        <p className="text-sm text-muted" data-testid="caption-clean-count">
          {captionCleanListText(name, mine.length)}
        </p>
        <Toggle
          checked={showWords}
          label="Show the words"
          data-testid="caption-clean-show"
          onChange={setShowWords}
        />
        {mine.length > 0 && (
          <ul
            className="max-h-56 divide-y divide-line overflow-y-auto rounded-md border border-line"
            data-testid="caption-clean-list"
            aria-label={`${name} words left out`}
          >
            {mine.map((w, i) => {
              const shown = showWords ? w.word : hiddenWordName(i);
              return (
                <li key={w.word} className="flex items-center gap-2 px-2 py-1">
                  <span
                    className="min-w-0 flex-1 truncate text-sm"
                    {...(showWords ? { lang: LANG_TAG[w.language] } : {})}
                    data-testid="caption-clean-word"
                  >
                    {shown}
                  </span>
                  <CleanWordRemove
                    shown={shown}
                    onRemove={() => {
                      save(all.filter((x) => x !== w));
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {said && (
          <Notice tone={said.ok ? 'info' : 'danger'} data-testid="caption-clean-said">
            {said.message}
          </Notice>
        )}
      </div>
    </Dialog>
  );
}
