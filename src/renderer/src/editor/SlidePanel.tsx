import { isBigMoment30 } from '../../../shared/big-moments30';
import { TransitionOptions30 } from '../ui/TransitionOptions30';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { ReactNode } from 'react';
import { phase2DurationOnSelection } from '../../../shared/phase2-transition-registry';
import { PaceField } from './TransitionPace';
import {
  BOLD_ONLY_KINDS,
  CUT,
  TRANSITION_NAMES,
  type Transition,
  type TransitionKind,
} from '../../../shared/model';
import type { EditDoc, EditSlide } from '../../../shared/slide-edit';
import { DARKEN_STRENGTHS } from '../../../shared/model';
import { cueInputName, slidesOf } from '../../../shared/slide-edit';
import { fileNameIn } from '../../../shared/library';
import { GROUP_COLOURS } from '../../../shared/group-colors';
import { useLibrary, useMedia } from '../library/library-store';
import { useInputNamed } from '../video-inputs/video-inputs-store';
import { Button } from '../ui/Button';
import { SectionTitle } from '../ui/SectionTitle';
import { cx } from '../ui/cx';
import { radioKeys, radioTabIndex } from '../ui/radio';
import { ColorInput, Field, NumberInput, Select, Slider, Textarea, TextInput } from '../ui/Field';
import { Check, Music, Trash2, X } from '../ui/icons';
import { Toggle } from '../ui/Toggle';
import { ConfirmDialog } from '../ui/Dialog';
import { commit, noteOutside, select, tell, useEditor } from './editor-store';
import { MediaPicker } from './MediaPicker';
import type { EditCue } from '../../../shared/slide-edit';
import {
  addGroup,
  applyLookToAll,
  changeGroup,
  changeSlide,
  cueSettings,
  findSlide,
  GROUP_COLORS,
  mapSlide,
  placeSlide,
  removeGroup,
  setBackgroundCue,
  setSoundCue,
} from './ops';
import { DeckTransitions } from './DeckTransitions';

/*
 * The slide panel: what the inspector shows when nothing on the slide is
 * selected. The slide itself (label, group, colour, hidden, notes), its
 * background picture or video and its sound, how it comes on and moves on,
 * its group, and the presentation's transition and loop.
 */

const COLOUR_NAMES = {
  [GROUP_COLOURS.teal]: 'Teal',
  [GROUP_COLOURS.indigo]: 'Indigo',
  [GROUP_COLOURS.orange]: 'Orange',
  [GROUP_COLOURS.purple]: 'Purple',
  [GROUP_COLOURS.amber]: 'Amber',
  [GROUP_COLOURS.cyan]: 'Cyan',
};

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="space-y-2 border-b border-line px-3 py-3" aria-label={title} data-testid={testId}>
      <SectionTitle>{title}</SectionTitle>
      {children}
    </section>
  );
}

/** Seconds as typed, kept as milliseconds. */
function Seconds({
  label,
  ms,
  onChange,
  min,
  max,
  testId,
}: {
  label: string;
  ms: number;
  onChange: (ms: number) => void;
  min: number;
  max: number;
  testId?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label={label} layout="inline">
      <NumberInput
        unit="s"
        min={min}
        max={max}
        step={0.1}
        data-testid={testId}
        value={draft ?? String(Math.round(ms / 100) / 10)}
        onFocus={() => {
          setDraft(String(Math.round(ms / 100) / 10));
        }}
        onBlur={() => {
          setDraft(null);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() !== '' && Number.isFinite(n))
            onChange(Math.round(Math.min(max, Math.max(min, n)) * 1000));
        }}
      />
    </Field>
  );
}

const DISSOLVE: Transition = { kind: 'dissolve', durationMs: 800 };

/**
 * A transition: one of the choices, with a length for any but a cut (Session 26d added fade through
 * black, slide and slow zoom; Session 27 the design lab's wipe, push, zoom, line by line and word by
 * word). `none` is "as the default".
 */
function TransitionField({
  label,
  value,
  noneLabel,
  onChange,
  testId,
}: {
  label: string;
  value: Transition | null;
  noneLabel: string | null;
  onChange: (t: Transition | null) => void;
  testId: string;
}) {
  const choice = value === null ? 'none' : value.kind;
  return (
    <div className="space-y-2">
      <Field label={label}>
        <Select
          className="w-full"
          data-testid={testId}
          value={choice}
          onChange={(e) => {
            const v = e.target.value;
            if (v === 'none') onChange(null);
            else if (v === 'cut') onChange(CUT);
            else
              onChange({
                kind: v as TransitionKind,
                durationMs: phase2DurationOnSelection(
                  v,
                  value,
                  value && value.kind !== 'cut' ? value.durationMs : DISSOLVE.durationMs,
                ),
              });
          }}
        >
          {noneLabel !== null && <option value="none">{noneLabel}</option>}
          <option value="cut">Cut (at once)</option>
          <TransitionOptions30 />
        </Select>
      </Field>
      {value && (BOLD_ONLY_KINDS.includes(value.kind) || isBigMoment30(value.kind)) && (
        <p className="pl-2 text-xs text-muted" data-testid={`${testId}-bold-note`}>
          {isBigMoment30(value.kind)
            ? `${value.kind === 'whirlwind' ? 'The boldest change: the slide breaks into pieces. Not for a slide with a murti or a saint’s photo.' : 'Big moments are calm changes.'} Reduced motion and screens that cannot draw them smoothly use Fade.`
            : 'It moves the words only on screens whose Look is Bold; other screens fade. Pictures always fade.'}
        </p>
      )}
      {value?.kind === 'words' && (
        <p className="pl-2 text-xs text-muted" data-testid={`${testId}-words-note`}>
          For titles and announcements: a kirtan's slides play it as Line cascade on Bold screens; other
          screens fade.
        </p>
      )}
      {value && value.kind !== 'cut' && (
        <div className="space-y-2 pl-2">
          <Seconds
            label="Taking"
            ms={value.durationMs}
            min={0.1}
            max={10}
            testId={`${testId}-seconds`}
            onChange={(durationMs) => {
              onChange({ kind: value.kind, durationMs });
            }}
          />
          <PaceField transition={value} testId={`${testId}-pace`} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

const describe = (t: Transition) =>
  t.kind === 'cut'
    ? 'a cut'
    : t.kind === 'dissolve'
      ? `a dissolve of ${t.durationMs / 1000} s`
      : `${TRANSITION_NAMES[t.kind].toLowerCase()} of ${t.durationMs / 1000} s`;

/** What Drashti does for presentations without a transition of their own (a setting, saved at once). */
/** Drashti's default transition, as last read or set (one for every page of the editor: Undo sets it back too). */
const useAppDefault = create<{ value: Transition | null }>(() => ({ value: null }));

/** Set Drashti's default transition (saved at once); shown as it is. */
async function setAppDefaultTransition(t: Transition): Promise<Transition | null> {
  const r = await window.drashti.library.setDefaultTransition(t);
  if (!r.ok) {
    tell(r.message);
    return null;
  }
  useAppDefault.setState({ value: r.transition });
  return r.transition;
}

/**
 * Drashti's default transition, for presentations without their own (a setting, saved at once): read as the panel
 * opens; changed here, one step for the editor's Undo and Redo too (Session 55, Part 17a), though it is not the
 * presentation's.
 */
function useDefaultTransition(): [Transition | null, (t: Transition) => void] {
  const value = useAppDefault((s) => s.value);
  useEffect(() => {
    void window.drashti.library.getDefaultTransition().then((t) => {
      useAppDefault.setState({ value: t });
    });
  }, []);
  const set = (t: Transition) => {
    const before = useAppDefault.getState().value;
    void setAppDefaultTransition(t).then((after) => {
      if (!after || !before) return;
      noteOutside({
        undo: () => void setAppDefaultTransition(before),
        redo: () => void setAppDefaultTransition(after),
      });
    });
  };
  return [value, set];
}

export function SlidePanel({ doc, slide }: { doc: EditDoc; slide: EditSlide }) {
  const group = doc.groups.find((g) => g.slides.some((s) => s.id === slide.id));
  const media = useMedia((s) => s.media);
  // Media's list once read (the editor reads it as it opens), and the library's own copy of this presentation while
  // the library shows it: the names of files the list leaves out (Session 54 review).
  const mediaRead = useMedia((s) => s.loaded);
  const libraryCopy = useLibrary((s) => (s.doc?.id === doc.presentationId ? s.doc : null));
  const [picking, setPicking] = useState<'background' | 'sound' | null>(null);
  const [askLook, setAskLook] = useState(false);
  const [appDefault, setAppDefault] = useDefaultTransition();
  const number = slidesOf(doc).findIndex((s) => s.id === slide.id) + 1;
  // A picture or video behind it, or a video input by its name (Session 51): the last, when it has more than one
  // (Session 52), as the slide going up plays.
  const background = slide.cues.findLast(
    (c) => c.kind === 'background' && (c.mediaId !== null || cueInputName(c) !== null),
  );
  const inputName = background ? cueInputName(background) : null;
  const inputHere = useInputNamed(inputName) !== null;
  // A file missing, as the slide going up has it: not found at import, as Media marks it (Session 52), or deleted from
  // the library, which Media's list leaves out (Session 54 review), once that list has been read.
  const missing = (mediaId: string | null) => {
    if (mediaId === null || !mediaRead) return false;
    return media.find((m) => m.id === mediaId)?.missing ?? true;
  };
  // Its picture or video missing (Session 52).
  const fileMissing = background !== undefined && missing(background.mediaId);
  // Its sound: the last, when it has more than one (Session 54), as the slide going up plays.
  const sound = slide.cues.findLast((c) => c.kind === 'audio' && c.mediaId);
  // Its file missing (Session 54), as its background's is said.
  const soundMissing = sound !== undefined && missing(sound.mediaId);
  // What else the slide has, kept as it is by a change here: never another sound or background cue, which a change to
  // its sound or background takes off with it (setSoundCue, setBackgroundCue: Session 54 review).
  const others = slide.cues.filter((c) => c.kind !== 'audio' && c.kind !== 'background');
  const nameOf = (cue: EditCue | undefined) => {
    const label = cue?.label ?? '';
    const id = cue?.mediaId ?? null;
    return (
      media.find((m) => m.id === id)?.name ??
      (libraryCopy && id !== null ? fileNameIn(libraryCopy, id) : null) ??
      (label !== '' ? label : 'A file from the library')
    );
  };

  const change = (fn: (d: EditDoc) => EditDoc, coalesce?: string) => {
    const now = useEditor.getState().doc;
    if (now) commit(fn(now), coalesce ? { coalesce } : {});
  };
  const setSlide = (patch: Parameters<typeof changeSlide>[2], coalesce?: string) => {
    change((d) => changeSlide(d, slide.id, patch), coalesce);
  };

  return (
    <div data-testid="slide-panel">
      <Section title={`Slide ${number}`} testId="slide-section">
        <Field label="Label" layout="inline">
          <TextInput
            className="flex-1"
            data-testid="slide-label"
            placeholder="For example Opening"
            maxLength={200}
            value={slide.label}
            onChange={(e) => {
              setSlide({ label: e.target.value }, `label:${slide.id}`);
            }}
          />
        </Field>
        <Field label="Group" layout="inline">
          <Select
            className="flex-1"
            data-testid="slide-group-choice"
            value={group?.id ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              change((d) => {
                const s = findSlide(d, slide.id);
                if (!s) return d;
                if (v !== 'new') return placeSlide(d, s, v, Number.MAX_SAFE_INTEGER);
                // A new group with this slide in it (the blank slide it comes with is not wanted).
                const made = addGroup(d, 'New group', null);
                const last = made.doc.groups.at(-1);
                if (!last) return d;
                const emptied = {
                  ...made.doc,
                  groups: made.doc.groups.map((g) => (g.id === last.id ? { ...g, slides: [] } : g)),
                };
                return placeSlide(emptied, s, last.id, 0);
              });
            }}
          >
            {doc.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name || 'No name'}
              </option>
            ))}
            <option value="new">A new group…</option>
          </Select>
        </Field>
        <Toggle
          label="Hidden in the show"
          checked={!slide.enabled}
          data-testid="slide-hidden"
          onChange={(hidden) => {
            setSlide({ enabled: !hidden });
          }}
        />
        <Toggle
          label="A colour behind it"
          checked={slide.background !== null}
          data-testid="slide-color-on"
          onChange={(on) => {
            setSlide({ background: on ? '#000000' : null });
          }}
        />
        {slide.background !== null && (
          <Field label="Colour" layout="inline" className="pl-2">
            <ColorInput
              data-testid="slide-color"
              value={slide.background.slice(0, 7)}
              onChange={(e) => {
                setSlide({ background: e.target.value }, `background:${slide.id}`);
              }}
            />
          </Field>
        )}
        {/* Darkening behind the words (Sessions 31–36, SLD-3): none unless chosen. Its name over it, so the select
            has the Inspector's width (alpha.27 A, ui-editor12: beside its name it had 72 px for its words, and
            "A band behind the words" and "The whole picture" were cut). */}
        <Field label="Darken behind the words">
          <Select
            data-testid="slide-darken"
            value={slide.darken?.kind ?? 'none'}
            onChange={(e) => {
              const kind = e.target.value;
              setSlide({
                darken:
                  kind === 'band' || kind === 'whole'
                    ? { kind, strength: slide.darken?.strength ?? 0.6 }
                    : null,
              });
            }}
          >
            <option value="none">None</option>
            <option value="band">A band behind the words</option>
            <option value="whole">The whole picture</option>
          </Select>
        </Field>
        {slide.darken && (
          <Field label="How dark" layout="inline" className="pl-2">
            <Select
              className="flex-1"
              data-testid="slide-darken-strength"
              value={String(slide.darken.strength)}
              onChange={(e) => {
                const kind = slide.darken?.kind ?? 'band';
                setSlide({ darken: { kind, strength: Number(e.target.value) } });
              }}
            >
              {DARKEN_STRENGTHS.map((s) => (
                <option key={s} value={String(s)}>
                  {Math.round(s * 100)}%
                </option>
              ))}
            </Select>
          </Field>
        )}
      </Section>

      {group && (
        <Section title="Group" testId="group-section">
          <Field label="Name" layout="inline">
            <TextInput
              className="flex-1"
              data-testid="group-name"
              maxLength={200}
              value={group.name}
              onChange={(e) => {
                change((d) => changeGroup(d, group.id, { name: e.target.value }), `group:${group.id}`);
              }}
            />
          </Field>
          <div
            role="radiogroup"
            aria-label="Group colour"
            className="flex flex-wrap items-center gap-1.5"
            onKeyDown={radioKeys<string | null>([null, ...GROUP_COLORS], group.color, (c) => {
              change((d) => changeGroup(d, group.id, { color: c }));
            })}
          >
            {[null, ...GROUP_COLORS].map((c, i) => (
              <button
                key={c ?? 'none'}
                type="button"
                role="radio"
                aria-checked={group.color === c}
                tabIndex={radioTabIndex(
                  group.color === c,
                  i,
                  [null, ...GROUP_COLORS].some((x) => x === group.color),
                )}
                aria-label={c ? COLOUR_NAMES[c] : 'No colour'}
                title={
                  c ? `Set the group colour to ${COLOUR_NAMES[c].toLowerCase()}` : 'Remove the group colour'
                }
                data-testid="group-color-choice"
                onClick={() => {
                  change((d) => changeGroup(d, group.id, { color: c }));
                }}
                className={cx(
                  'flex h-7 w-7 items-center justify-center rounded-md border-2',
                  group.color === c ? 'border-fg' : 'border-line-strong',
                )}
                style={{ background: c ?? 'transparent' }}
              >
                {group.color === c && (
                  <Check size={14} aria-hidden="true" className={c ? 'text-white' : 'text-fg'} />
                )}
                {c === null && group.color !== c && <X size={14} aria-hidden="true" className="text-muted" />}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            disabled={doc.groups.length < 2}
            onClick={() => {
              change((d) => removeGroup(d, group.id));
              const left = doc.groups.find((g) => g.id !== group.id)?.slides[0];
              if (left) useEditor.setState({ slideId: left.id, selection: [] });
            }}
          >
            Delete this group and its slides
          </Button>
        </Section>
      )}

      <Section title="Behind it and with it" testId="cues-section">
        <div className="space-y-1.5">
          {background ? (
            <p className="text-sm break-words" data-testid="background-cue">
              Background: {inputName !== null ? `the video input “${inputName}”` : nameOf(background)}
            </p>
          ) : (
            <p className="text-sm text-muted">No background picture or video</p>
          )}
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="sm"
              title="Choose a picture, video or video input behind this slide"
              onClick={() => setPicking('background')}
              data-testid="choose-background"
            >
              {background ? 'Change background…' : 'Choose background…'}
            </Button>
            {background && (
              <Button
                size="sm"
                variant="ghost"
                title="Take the background off this slide"
                onClick={() => {
                  change((d) => mapSlide(d, slide.id, (s) => setBackgroundCue(s, null)));
                }}
              >
                Remove background
              </Button>
            )}
          </div>
        </div>
        {/* A video input this computer has none of (Session 51): another computer's, say. */}
        {inputName !== null && !inputHere && (
          <p className="text-xs text-warning-fg" data-testid="background-input-missing">
            No video input called “{inputName}” is on this computer: here the background stays as it was when
            this slide goes up. On a computer with an input of that name, it goes up there.
          </p>
        )}
        {/* Its file missing (Session 52): the background stays as it was, as for an input not here. */}
        {fileMissing && (
          <p className="text-xs text-warning-fg" data-testid="background-file-missing">
            The file “{nameOf(background)}” is missing: the background stays as it was when this slide goes
            up.
          </p>
        )}
        {background && inputName === null && (
          <BackgroundSettings
            cue={background}
            kind={media.find((m) => m.id === background.mediaId)?.kind}
            onChange={(fit, loop) => {
              const settings = cueSettings(background);
              const kind = settings.media ?? 'image';
              change((d) =>
                mapSlide(d, slide.id, (s) =>
                  setBackgroundCue(s, { id: background.mediaId ?? '', kind, fit, loop }),
                ),
              );
            }}
          />
        )}
        <div className="space-y-1.5">
          {sound ? (
            <p className="text-sm break-words" data-testid="sound-cue">
              <Music size={14} aria-hidden="true" className="mr-1 inline" />
              {nameOf(sound)}
            </p>
          ) : (
            <p className="text-sm text-muted">No sound</p>
          )}
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="sm"
              title="Choose the sound that plays when this slide goes up"
              onClick={() => setPicking('sound')}
              data-testid="choose-sound"
            >
              {sound ? 'Change sound…' : 'Choose sound…'}
            </Button>
            {sound && (
              <Button
                size="sm"
                variant="ghost"
                title="Take the sound off this slide"
                onClick={() => {
                  change((d) => mapSlide(d, slide.id, (s) => setSoundCue(s, null)));
                }}
              >
                Remove sound
              </Button>
            )}
          </div>
        </div>
        {/* Its file missing (Session 54): what is playing carries on, as LIVE says. */}
        {soundMissing && (
          <p className="text-xs text-warning-fg" data-testid="sound-file-missing">
            The file “{nameOf(sound)}” is missing: the sound stays as it was when this slide goes up.
          </p>
        )}
        {sound && (
          <SoundSettings
            cue={sound}
            onChange={(volume, loop, coalesce) => {
              change(
                (d) =>
                  mapSlide(d, slide.id, (s) => setSoundCue(s, { id: sound.mediaId ?? '', volume, loop })),
                coalesce,
              );
            }}
          />
        )}
        {others.length > 0 && (
          <p className="text-xs text-faint" data-testid="other-cues">
            Also on this slide, kept as they are: {others.map((c) => c.label || c.kind).join(', ')}.
          </p>
        )}
      </Section>

      <Section title="Notes" testId="notes-section">
        <Textarea
          aria-label="Notes, shown on the stage screens"
          data-testid="slide-notes"
          className="min-h-20 w-full text-sm"
          placeholder="Shown on the stage screens while this slide is up"
          maxLength={20_000}
          value={slide.notes}
          onChange={(e) => {
            setSlide({ notes: e.target.value }, `notes:${slide.id}`);
          }}
        />
      </Section>

      <Section title="Coming on and moving on" testId="timing-section">
        {slide.deck ? (
          // A deck's slide (Session 54, C2): the deck's own transition, Drashti's over or instead of it, and each click's.
          <DeckTransitions
            deck={slide.deck}
            onChange={(deck, coalesce) => {
              setSlide({ deck }, `${coalesce}:${slide.id}`);
            }}
          />
        ) : (
          <TransitionField
            label="Comes on with"
            testId="slide-transition"
            value={slide.transition}
            noneLabel={`The presentation’s (${describe(doc.transition ?? appDefault ?? CUT)})`}
            onChange={(transition) => {
              setSlide({ transition }, `transition:${slide.id}`);
            }}
          />
        )}
        <Toggle
          label="Moves on by itself"
          checked={slide.autoAdvanceMs !== null}
          data-testid="slide-auto"
          onChange={(on) => {
            setSlide({ autoAdvanceMs: on ? 5000 : null });
          }}
        />
        {slide.autoAdvanceMs !== null && (
          <div className="pl-2">
            <Seconds
              label="After"
              ms={slide.autoAdvanceMs}
              min={0.5}
              max={3600}
              testId="slide-auto-seconds"
              onChange={(autoAdvanceMs) => {
                setSlide({ autoAdvanceMs }, `auto:${slide.id}`);
              }}
            />
          </div>
        )}
      </Section>

      <Section title="The presentation" testId="presentation-section">
        <TransitionField
          label="Slides come on with"
          testId="presentation-transition"
          value={doc.transition}
          noneLabel={`Drashti’s default (${describe(appDefault ?? CUT)})`}
          onChange={(transition) => {
            change((d) => ({ ...d, transition }), 'presentation-transition');
          }}
        />
        <Toggle
          label="Loop back to the first slide"
          checked={doc.loop}
          data-testid="presentation-loop"
          onChange={(loop) => {
            change((d) => ({ ...d, loop }));
          }}
        />
        {/* text-pretty: "off." was alone on the last line (alpha.27 A, ui-editor12). */}
        <p className="text-xs text-pretty text-faint">
          After the last slide, the first comes again: by Next and when slides move on by themselves, until
          something else goes up or this is turned off.
        </p>
        <div className="flex flex-col items-start gap-2 pt-1">
          <Button size="sm" onClick={() => setAskLook(true)} data-testid="apply-look">
            Give every slide this slide’s look
          </Button>
        </div>
      </Section>

      <Section title="For every presentation" testId="app-section">
        {appDefault && (
          <TransitionField
            label="Drashti’s default"
            testId="app-transition"
            value={appDefault}
            noneLabel={null}
            onChange={(t) => {
              if (t) setAppDefault(t);
            }}
          />
        )}
        <p className="text-xs text-faint">
          For presentations without a transition of their own. It changes at once, without saving.
        </p>
      </Section>

      {picking && (
        <MediaPicker
          title={
            picking === 'sound' ? 'A sound for this slide' : 'A background picture or video for this slide'
          }
          sounds={picking === 'sound'}
          onClose={() => {
            setPicking(null);
          }}
          // Behind the slide, one of this computer's video inputs too (Session 51), by its name.
          {...(picking === 'background'
            ? {
                onChooseInput: (name: string) => {
                  setPicking(null);
                  change((d) => mapSlide(d, slide.id, (s) => setBackgroundCue(s, { input: name })));
                },
              }
            : {})}
          onChoose={(m) => {
            const which = picking;
            setPicking(null);
            change((d) =>
              mapSlide(d, slide.id, (s) =>
                which === 'sound'
                  ? setSoundCue(s, { id: m.id, volume: 1, loop: false })
                  : m.kind === 'audio'
                    ? s
                    : setBackgroundCue(s, { id: m.id, kind: m.kind, fit: 'fill', loop: m.kind === 'video' }),
              ),
            );
          }}
        />
      )}
      {askLook && (
        <ConfirmDialog
          title="Give every slide this look?"
          confirmLabel="Give them this look"
          confirmVariant="primary"
          testId="apply-look-confirm"
          onCancel={() => {
            setAskLook(false);
          }}
          onConfirm={() => {
            setAskLook(false);
            change((d) => applyLookToAll(d, slide.id));
            select([]);
            tell(
              'Every slide has this slide’s look now. Undo takes it back; nothing is saved until you save.',
            );
          }}
        >
          <p>
            Every other slide takes this slide’s colour, its shapes, and the place and style of its words
            (each language in its look here). Their words stay as they are.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function BackgroundSettings({
  cue,
  kind,
  onChange,
}: {
  cue: EditCue;
  kind: string | undefined;
  onChange: (fit: 'fit' | 'fill' | 'stretch', loop: boolean) => void;
}) {
  const s = cueSettings(cue);
  const fit = s.fit ?? 'fit';
  const loop = s.loop === true;
  return (
    <div className="space-y-2 pl-2">
      <Field label="Fit" layout="inline">
        <Select
          className="flex-1"
          data-testid="background-fit"
          value={fit}
          onChange={(e) => {
            onChange(e.target.value as 'fit' | 'fill' | 'stretch', loop);
          }}
        >
          <option value="fit">Fit inside</option>
          <option value="fill">Fill the screen</option>
          <option value="stretch">Stretch</option>
        </Select>
      </Field>
      {(kind === 'video' || s.media === 'video') && (
        <Toggle
          label="Loop the video"
          checked={loop}
          onChange={(on) => {
            onChange(fit, on);
          }}
        />
      )}
    </div>
  );
}

function SoundSettings({
  cue,
  onChange,
}: {
  cue: EditCue;
  onChange: (volume: number, loop: boolean, coalesce?: string) => void;
}) {
  const s = cueSettings(cue);
  const volume = typeof s.volume === 'number' ? s.volume : 1;
  const loop = s.loop === true;
  return (
    <div className="space-y-2 pl-2">
      <Field label="Volume" layout="inline">
        <Slider
          value={Math.round(volume * 100)}
          min={0}
          max={100}
          format={(v) => `${v}%`}
          data-testid="sound-volume"
          onChange={(e) => {
            onChange(Number(e.target.value) / 100, loop, `volume:${cue.id}`);
          }}
        />
      </Field>
      <Toggle
        label="Play it again at the end"
        checked={loop}
        onChange={(on) => {
          onChange(volume, on);
        }}
      />
    </div>
  );
}
