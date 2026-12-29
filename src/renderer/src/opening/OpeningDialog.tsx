import { useEffect, useMemo, useState } from 'react';
import { Words31 } from '../ui/movement/Answers31';
import { mediaUrl } from '../../../shared/video-and-sound/media';
import {
  type OpeningFilm,
  openingFilmUrl,
  openingPhotoUrl,
  type OpeningPlan,
  openingPlanOf,
  type OpeningView,
} from '../../../shared/wallpapers/opening';
import { MediaPicker } from '../editor/tools/MediaPicker';
import { ImportFilesButton } from '../library/list/MediaList';
import { MediaStill } from '../render/video/MediaStill';
import { SectionTitle } from '../ui/panels/SectionTitle';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { FolderOpen, ImagePlus, Play, X } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { Toggle } from '../ui/buttons/Toggle';
import { copyFailed } from './copies';
import { closeOpening, loadPack, openOpening, take, useOpening } from './opening-store';
import { OpeningPlayer } from './OpeningPlayer';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { Waiting } from '../ui/numbers/Waiting';

/*
 * File › Opening… (Session 55, Pro Mode; alpha.16, the owner's words of 11 Nov 2026): whether Drashti opens with its
 * photo (from Media), the opening pack's sound if one is loaded (taken out here), a preview of it, and Load the opening
 * pack…, which makes the pack's photo 1 and its sound the opening's. Every change is kept at once. With no photo chosen,
 * its preview is the default photo of the owner's openings (main/opening/opening-photo.ts), as the opening shows it, with
 * no sound. And which of their films plays instead.
 */

export function OpeningWindow() {
  const view = useOpening((s) => s.view);
  useEffect(() => {
    openOpening();
    return closeOpening;
  }, []);
  return view && <OpeningForm view={view} />;
}

/**
 * The plan as it would play now: the photo's copy once made (its whole file until then), with the pack's sound; with
 * no photo chosen (or it gone from Media), the default photo, with no sound.
 */
function planOf(view: OpeningView): OpeningPlan | null {
  const { photo, film } = view;
  const plan = openingPlanOf(
    photo && !photo.gone ? (photo.ready ? openingPhotoUrl(photo.mediaId) : mediaUrl(photo.mediaId)) : null,
    film ? null : (view.sound?.url ?? null),
    view.defaultPhoto,
  );
  return plan && film ? { ...plan, film } : plan;
}

const FILM_NAMES: Record<OpeningFilm, string> = {
  doors: 'The mandir’s doors',
  hole: 'Black hole',
  two: 'Two worlds',
  space: 'Space flight',
};

function OpeningForm({ view }: { view: OpeningView }) {
  const problem = useOpening((s) => s.problem);
  const loading = useOpening((s) => s.loading);
  const [picking, setPicking] = useState(false);
  // The preview plays again each time Play is pressed (a new key), and shows its photo until then.
  const [play, setPlay] = useState(0);
  const plan = useMemo(() => planOf(view), [view]);
  const keep = (photo: string | null) => {
    void window.drashti.opening.setChoice({ photo }).then(take);
  };
  const chosen = view.photo;
  const { film } = view;
  return (
    <Dialog
      title="Opening"
      subtitle="The mandir’s own photo as Drashti starts. On this screen only."
      size="lg"
      onClose={closeOpening}
      closeLabel="Close the opening"
      testId="opening-dialog"
      footer={<Button onClick={closeOpening}>Close</Button>}
    >
      <div className="space-y-5">
        <Toggle
          checked={view.on}
          label="Play the opening as Drashti starts"
          data-testid="opening-on"
          onChange={(on) => {
            void window.drashti.opening.setOn(on).then(take);
          }}
        />
        {plan && (
          <section aria-label="Preview" className="space-y-2">
            <div className="relative aspect-video w-full max-w-md overflow-hidden rounded-lg bg-black">
              {play > 0 ? (
                <OpeningPlayer
                  key={play}
                  plan={plan}
                  className="absolute inset-0"
                  testId="opening-preview"
                  onDone={() => {
                    setPlay(0);
                  }}
                />
              ) : (
                <img
                  src={film ? openingFilmUrl(film, 'lit') : plan.photo}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 size-full object-contain"
                />
              )}
            </div>
            <Button
              icon={Play}
              data-testid="opening-play"
              onClick={() => {
                setPlay((n) => n + 1);
              }}
            >
              Play the preview
            </Button>
          </section>
        )}
        {view.films.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">What plays</legend>
            <div className="flex flex-wrap gap-2">
              {[undefined, ...view.films].map((plays) => (
                <Button
                  key={plays ?? 'photo'}
                  variant={film === plays ? 'primary' : 'secondary'}
                  aria-pressed={film === plays}
                  data-testid={`opening-plays-${plays ?? 'photo'}`}
                  onClick={() => {
                    if (plays) void window.drashti.opening.setChoice({ film: plays }).then(take);
                    else keep(chosen?.gone ? null : (chosen?.mediaId ?? null));
                  }}
                >
                  {plays ? FILM_NAMES[plays] : 'A photo'}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        {!film && (
          <>
            <section aria-labelledby="opening-photo-title" className="space-y-2">
              <SectionTitle id="opening-photo-title">Photo</SectionTitle>
              <div data-testid="opening-photo" className="flex items-center gap-3">
                {chosen ? (
                  <>
                    <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-md bg-black">
                      {!chosen.gone && <MediaStill mediaId={chosen.mediaId} media="image" fit="fit" />}
                    </div>
                    <p className="min-w-0 truncate text-sm" title={chosen.name}>
                      {!chosen.gone && !chosen.ready && !copyFailed(chosen.mediaId) && (
                        <Waiting kind="files" className="mr-1.5" />
                      )}
                      <Words31>
                        {chosen.gone
                          ? 'No longer in Media: Drashti’s default photo plays instead'
                          : chosen.ready || copyFailed(chosen.mediaId)
                            ? chosen.name
                            : 'Getting it ready…'}
                      </Words31>
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted">
                    None chosen: Drashti’s default photo plays, with no sound.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  icon={ImagePlus}
                  data-testid="opening-choose-photo"
                  onClick={() => {
                    setPicking(true);
                  }}
                >
                  {chosen ? 'Choose another photo from Media…' : 'Choose a photo from Media…'}
                </Button>
                {chosen && (
                  <Button
                    icon={X}
                    data-testid="opening-remove-photo"
                    onClick={() => {
                      keep(null);
                    }}
                  >
                    Take the photo out
                  </Button>
                )}
              </div>
            </section>
            <section aria-labelledby="opening-sound-title" className="space-y-2">
              <SectionTitle id="opening-sound-title">Sound</SectionTitle>
              <p data-testid="opening-sound" className={view.sound ? 'text-sm' : 'text-sm text-muted'}>
                {view.sound ? (
                  <>
                    <span className="font-medium">{view.sound.name}</span>, from the opening pack: it plays
                    gently with the photo for its one second, never with Drashti’s default photo.
                  </>
                ) : (
                  'No sound. One comes with an opening pack.'
                )}
              </p>
              {view.sound && (
                <Button
                  icon={X}
                  data-testid="opening-remove-sound"
                  onClick={() => {
                    void window.drashti.opening.removeSound().then(take);
                  }}
                >
                  Take the sound out
                </Button>
              )}
            </section>
          </>
        )}
        <section aria-labelledby="opening-pack-title" className="space-y-2">
          <SectionTitle id="opening-pack-title">The opening pack</SectionTitle>
          <p className="text-sm text-muted">
            A folder made for this, with a photo and a sound. They take the place of what is chosen here.
          </p>
          <Button
            icon={FolderOpen}
            data-testid="opening-load-pack"
            waits={loading}
            onClick={() => {
              void loadPack();
            }}
          >
            {loading ? 'Loading the opening pack…' : 'Load the opening pack…'}
          </Button>
        </section>
        <MoreAbout>
          <p>The hall’s screens, a node, the stream and the phones never show it.</p>
          <p>Any key, click or tap ends it at once.</p>
          <p>With no photo chosen, Drashti’s own photo comes in, with no sound.</p>
          <p>
            In a pack the photo is photos/1.jpg; the sound, if there is one, is sound.mp3, sound.m4a or
            sound.wav beside the photos folder. The photo comes into Media.
          </p>
        </MoreAbout>
        {problem && (
          <Notice tone="danger" data-testid="opening-problem">
            {problem}
          </Notice>
        )}
      </div>
      {picking && (
        <MediaPicker
          title="Choose a photo for the opening"
          picturesOnly
          importButton={<ImportFilesButton />}
          onChoose={(media) => {
            setPicking(false);
            keep(media.id);
          }}
          onClose={() => {
            setPicking(false);
          }}
        />
      )}
    </Dialog>
  );
}
