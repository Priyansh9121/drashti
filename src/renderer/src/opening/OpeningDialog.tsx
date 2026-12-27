import { useEffect, useMemo, useState } from 'react';
import { Words31 } from '../ui/movement/Answers31';
import { mediaUrl } from '../../../shared/video-and-sound/media';
import {
  type OpeningFilm,
  openingFilmPlan,
  openingPhotoUrl,
  type OpeningPlan,
  openingPlanOf,
  type OpeningView,
  SIGN_IN_GROUNDS,
  type SignInGround,
} from '../../../shared/wallpapers/opening';
import { MediaPicker } from '../editor/tools/MediaPicker';
import { ImportFilesButton } from '../library/list/MediaList';
import { MediaStill } from '../render/video/MediaStill';
import { SectionTitle } from '../ui/panels/SectionTitle';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { FolderOpen, ImagePlus, Play, X } from '../ui/drawing/icons';
import { motionOff } from '../ui/movement/motion';
import { Notice } from '../ui/dialogs/Notice';
import { Toggle } from '../ui/buttons/Toggle';
import { copyFailed } from './copies';
import { closeOpening, connectOpening, loadPack, take, useOpening } from './opening-store';
import { OpeningPlayer } from './OpeningPlayer';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { Waiting } from '../ui/numbers/Waiting';

/*
 * File › Opening… (Session 55, Pro Mode; alpha.16, the owner's words of 11 Nov 2026): whether Drashti opens with its
 * two seconds, its one photo (from Media), the opening pack's sound if one is loaded (taken out here), a preview of
 * it, and Load the opening pack…, which makes the pack's photo 1 and its sound the opening's. Every change is kept at
 * once. With no photo chosen, its preview is Drashti's default photo (the owner's decision of 5 Nov 2026), as the
 * opening plays it, with no sound.
 */

export function OpeningDialog() {
  const open = useOpening((s) => s.open);
  const view = useOpening((s) => s.view);
  useEffect(() => {
    connectOpening();
  }, []);
  if (!open || !view) return null;
  return <OpeningForm view={view} />;
}

/**
 * The plan as it would play now: the photo's copy once made (its whole file until then), with the pack's sound; with
 * no photo chosen (or it gone from Media), the default photo, with no sound.
 */
function planOf(view: OpeningView): OpeningPlan {
  const { photo, film } = view;
  if (film && view.films.includes(film)) return openingFilmPlan(film);
  return openingPlanOf(
    photo && !photo.gone ? (photo.ready ? openingPhotoUrl(photo.mediaId) : mediaUrl(photo.mediaId)) : null,
    view.sound?.url ?? null,
    view.defaultPhoto,
    view.defaultMotion === true,
  );
}

const FILM_NAMES: Record<OpeningFilm, string> = {
  doors: 'The mandir’s doors',
  hole: 'Black hole',
  two: 'Two worlds',
  space: 'Space flight',
};
const FILM_STORIES: Record<OpeningFilm, string> = {
  doors: 'A diya is lit, the carved doors open, and Drashti is there.',
  hole: 'A black hole comes near with its glowing gas, you fall into its dark, and Drashti is there.',
  two: 'Another Earth comes near over a sea of clouds, the light opens, and Drashti is there.',
  space: 'You fly over the Moon, the Earth rises, and Drashti is there as you fall towards India.',
};
const GROUND_NAMES: Record<SignInGround, string> = { earth: 'The Earth', doors: FILM_NAMES.doors };

export function OpeningForm({ view }: { view: OpeningView }) {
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
  const filmed = plan.film !== undefined;
  return (
    <Dialog
      title="Opening"
      subtitle="The mandir’s own photo, or a short film, as Drashti starts. On this screen only."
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
        <section aria-label="Preview" className="space-y-2">
          <div className="relative aspect-video w-full max-w-md overflow-hidden rounded-lg bg-black">
            {play > 0 ? (
              <OpeningPlayer
                key={play}
                plan={plan}
                still={motionOff()}
                className="absolute inset-0"
                testId="opening-preview"
                onDone={() => {
                  setPlay(0);
                }}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">
                {plan.photo ? (
                  <img
                    src={plan.still ?? plan.photo}
                    alt=""
                    draggable={false}
                    className="size-full object-contain"
                  />
                ) : (
                  'The lamp lights'
                )}
              </div>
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
        {view.films.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">What plays</legend>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={filmed ? 'secondary' : 'primary'}
                aria-pressed={!filmed}
                data-testid="opening-plays-photo"
                onClick={() => {
                  if (filmed) keep(chosen?.gone ? null : (chosen?.mediaId ?? null));
                }}
              >
                A photo
              </Button>
              {view.films.map((film) => (
                <Button
                  key={film}
                  variant={plan.film === film ? 'primary' : 'secondary'}
                  aria-pressed={plan.film === film}
                  data-testid={`opening-film-${film}`}
                  onClick={() => {
                    void window.drashti.opening.setChoice({ film }).then(take);
                  }}
                >
                  {FILM_NAMES[film]}
                </Button>
              ))}
            </div>
            {plan.film && (
              <p className="text-sm text-muted">
                {FILM_STORIES[plan.film]} Four and a half seconds, with no sound.
              </p>
            )}
          </fieldset>
        )}
        {!filmed && (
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
                    gently with the photo for its two seconds, never with Drashti’s default photo.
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
        <fieldset className="space-y-2">
          <legend className="mb-2 font-medium">The sign-in page</legend>
          <div className="flex flex-wrap gap-2">
            {SIGN_IN_GROUNDS.map((ground) => (
              <Button
                key={ground}
                variant={view.ground === ground ? 'primary' : 'secondary'}
                aria-pressed={view.ground === ground}
                data-testid={`sign-in-ground-${ground}`}
                onClick={() => {
                  void window.drashti.opening.setChoice({ ground }).then(take);
                }}
              >
                {GROUND_NAMES[ground]}
              </Button>
            ))}
          </div>
          <p className="text-sm text-muted">What stands behind the card where people sign in.</p>
        </fieldset>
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
