import type { ReactNode } from 'react';
import { shortcutText } from '../../../shared/controls/keymap';
import { useKeymapNow } from '../operator/keys/single-keys-store';
import { PlacedInParent } from '../render/slide/Placed';
import { SlideView } from '../render/slide/SlideView';
import { PictureBox } from '../ui/Near';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { LogOut } from '../ui/drawing/icons';
import { Kbd } from '../ui/drawing/Kbd';
import { openWelcome } from '../setup/Welcome';
import { Columns } from '../operator/layout/Layout';
import { LiveLines, LivePreview } from '../operator/live/LivePreview';
import { NextBack, Oops } from '../operator/keys/NextBack';
import type { OperatorAction } from '../../../shared/controls/keymap';
import { runPractice, stopPractice, usePractice } from './practice-store';
import { ownNames } from '../ui/own-names';

/*
 * The practice show's window (Session 26g): a banner saying nothing is on the screens, the keys to
 * try, the placeholder slides in the middle and LIVE on the right, with the show controls along the
 * bottom as in a show. Nothing here reaches the main process (practice-store.ts).
 */

export function PracticeShow({
  platform,
  run,
  alerts,
}: {
  platform: string;
  run: (action: OperatorAction) => void;
  /** The window's alerts, over the practice slides alone, as over a show's (alpha.31). */
  alerts: ReactNode;
}) {
  // A playlist practised (Session 55, Part 4), or the first start's placeholder slides.
  const playlist = usePractice((s) => s.source.playlist);
  return (
    <>
      <div
        role="status"
        data-testid="practice-banner"
        data-playlist={playlist ?? undefined}
        className="flex shrink-0 items-center gap-3 border-b border-line border-l-4 border-l-accent bg-panel-2 px-4 py-2 text-sm"
      >
        {playlist === null ? (
          <p className="min-w-0 flex-1">
            <b>Practice show.</b> Placeholder slides on this screen only: nothing is on the screens, and
            nothing is saved.
          </p>
        ) : (
          <p className="min-w-0 flex-1">
            <b>
              Practising “<bdi>{playlist}</bdi>”.
            </b>{' '}
            In this window only: nothing goes on the screens, the phones or the stream, and nothing is saved.
          </p>
        )}
        <Button
          size="sm"
          icon={LogOut}
          data-testid="practice-leave"
          onClick={() => {
            stopPractice();
            if (playlist === null) openWelcome();
          }}
        >
          {playlist === null ? 'Leave the practice show' : 'Stop practising'}
        </Button>
      </div>
      <Columns
        left={<TryTheKeys platform={platform} />}
        alerts={alerts}
        middle={<PracticeSlides />}
        right={
          <aside className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-3" aria-label="Live">
            {/* Oops beside the LIVE word, as in a show (alpha.28 UI P5). */}
            <LivePreview oops={<Oops platform={platform} run={run} />} />
            <NextBack platform={platform} run={run} />
            {/* LIVE's own rows and lines, under Next and Back as in a show (alpha.24, liverows). No cued video's card
            here (a25 item 42, B): it was the show's cue, and its Go acted on the hall's screens; the show's cue waits
            and its card is back when practice ends. The live zoom's buttons are the show's, never here. */}
            <LiveLines />
          </aside>
        }
      />
    </>
  );
}

/** The keys a show runs on, to try here. */
function TryTheKeys({ platform }: { platform: string }) {
  // Only keys that act: Black-out has none while B, . and ? are turned off (Session 37); the
  // Wallpaper keeps F12 (Session 55, the Logo's key, as the operators press it).
  const keymap = useKeymapNow();
  const keys: { what: string; key: string }[] = [
    { what: 'Next slide', key: shortcutText('next', platform, keymap) },
    { what: 'Back a slide', key: shortcutText('previous', platform, keymap) },
    { what: 'Black-out', key: shortcutText('toggleBlackout', platform, keymap) },
    { what: 'The wallpaper', key: shortcutText('toggleWallpaper', platform, keymap) },
    { what: 'Clear all', key: shortcutText('clearAll', platform, keymap) },
  ].filter((k) => k.key !== '');
  return (
    // It scrolls in a window too short for it (Session 51), as the slides and LIVE beside it do: the column clips.
    <section
      aria-labelledby="practice-keys"
      className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-[var(--room-gap,12px)] text-sm"
    >
      <h2
        id="practice-keys"
        className="flex h-6 items-center text-2xs font-bold tracking-wider text-heading uppercase"
      >
        Try the keys
      </h2>
      {/* No word alone on its last line (alpha.27, ui-flows12: "up." alone in the 1024 px window's column). */}
      <p className="text-pretty text-muted">They work here as in a show. Press a slide to put it up.</p>
      <ul className="space-y-2" data-testid="practice-keys">
        {keys.map((k) => (
          <li key={k.what} className="flex items-center justify-between gap-2 border-b border-line pb-2">
            <span>{k.what}</span>
            <Kbd>{k.key}</Kbd>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The placeholder slides, or the practised playlist's rows, as thumbnails to put up. */
function PracticeSlides() {
  const slides = usePractice((s) => s.source.slides);
  const labels = usePractice((s) => s.source.labels);
  const playlist = usePractice((s) => s.source.playlist);
  const live = usePractice((s) => s.practice.index);
  return (
    <main aria-labelledby="practice-slides" className="flex min-h-0 flex-1 flex-col">
      {/* Share LIVE's header centre at each room breakpoint, with the slides' existing type and horizontal inset. */}
      <h2
        id="practice-slides"
        className="flex shrink-0 items-center border-b border-line px-4 text-base leading-8 font-bold"
        style={{ height: 'calc(2 * var(--room-gap, 12px) + 6 * var(--spacing, 4px))' }}
      >
        <span className="min-w-0 truncate" title={playlist ?? undefined}>
          {playlist === null ? 'Practice slides' : ownNames(`Practising “${playlist}”`)}
        </span>
      </h2>
      <ol
        className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] content-start gap-3 overflow-y-auto p-4"
        data-testid="practice-slides"
      >
        {slides.map((slide, i) => {
          const on = live === i;
          return (
            <li key={slide.id}>
              <button
                type="button"
                data-testid="practice-thumb"
                data-show-control
                aria-current={on ? 'true' : undefined}
                aria-label={`Practice slide ${String(i + 1)}, ${labels[i] ?? ''}${on ? ' (live)' : ''}`}
                onClick={() => {
                  runPractice({ goTo: i });
                }}
                className={cx(
                  'w-full overflow-hidden rounded-lg border-2 bg-black bg-clip-padding text-left',
                  on ? 'border-live-edge shadow-live-thumb' : 'border-line shadow-thumb hover:border-field',
                )}
              >
                <PictureBox
                  className="pointer-events-none relative block aspect-video w-full bg-black"
                  data-a11y-picture
                >
                  <PlacedInParent content={slide} mode="fit" className="absolute inset-0">
                    <SlideView slide={slide} media="still" />
                  </PlacedInParent>
                </PictureBox>
                <span
                  className={cx(
                    'flex h-7 items-center gap-2 px-2 text-xs',
                    on ? 'bg-live text-white' : 'bg-panel-2 text-muted',
                  )}
                >
                  <span className="font-bold tabular-nums">{i + 1}</span>
                  <span className="flex-1 truncate font-bold" title={labels[i]}>
                    {labels[i]}
                  </span>
                  {on && <span className="font-bold tracking-wider">LIVE</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
