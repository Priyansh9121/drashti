import { useEffect, useMemo, useState } from 'react';
import { groupLookIn } from '../../../../shared/controls/looks';
import { type HallPicture, hallPictureSchema } from '../../../../shared/stage/stage-layouts';
import { useEngine } from '../../engine/engine-store';
import { preloadFonts } from '../../render/letters/fonts';
import { PlacedInParent } from '../../render/slide/Placed';
import { PreviewsContext } from '../../render/slide/previews';
import { LiveVideoLinks } from '../../render/video/live-video';
import { liveVideoLink } from '../live-video';
import { StageScreen } from '../../render/stage-screen/StageScreen';
import { api } from '../device';
import { onListsChanged, onOnline, startFeed, useFeed } from '../feed';
import { networkPreviews } from '../previews';
import { ClockStyleContext } from '../../render/timer/clock-style';
import { type ClockStyle, validClockStyle } from '../../../../shared/words/format';
import { useStopFade } from '../../render/video/StopFade';
import { PhoneStopped } from '../Stopped';
import { cx } from '../../ui/drawing/cx';
import { enterFullScreen } from './full-screen';
import { MoveToSecure } from '../MoveToSecure';

/*
 * The stage display in a browser (a Stage device: a tablet on the stage, a
 * TV's browser): exactly what a stage screen shows, drawn by the same
 * StageView from the same state, as the first stage group shows it in the
 * live Look (a Look switch reaches it at once, through the feed), with the
 * engine's clock. Watch-only. While the connection is down it keeps the
 * last picture, as an output does, and says so in a small line; it
 * reconnects by itself.
 *
 * A layout's audience picture box (Session 51) draws the hall as Drashti's own
 * stage screens draw it (its group and canvas, and Audience off, from the
 * stage's answer), as the phone remote's live picture does: pictures and
 * videos as the same small previews, under the same rules, and no video input
 * or window, which are on Drashti's computer. With no audience group at all
 * it says so (Session 52), and until the answer comes it is black alone.
 */

const CANVAS = { width: 1920, height: 1080 };

/** How long the Full screen button stays after the page opens, a touch, a click or a key (alpha.27, ui-phones12). */
const BUTTON_MS = 4000;

/**
 * The Full screen button lies over the stage's own picture, where a layout's clock often is: shown as the page opens
 * and again at a touch, a click or a key, then out of the way (alpha.27, ui-phones12: on a tablet not made full screen,
 * and on a TV's browser, it covered the clock for good). Taking no tap once it has faded, so a tap there reaches the
 * stage, yet still there for a screen reader; never out of the way while it has the focus.
 */
function useShownAWhile(): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- when the Full screen button steps aside: never a frame of the stage's
    let timer = setTimeout(() => {
      setShown(false);
    }, BUTTON_MS);
    const wake = () => {
      setShown(true);
      clearTimeout(timer);
      // eslint-disable-next-line no-restricted-syntax -- when the Full screen button steps aside: never a frame of the stage's
      timer = setTimeout(() => {
        setShown(false);
      }, BUTTON_MS);
    };
    const kinds = ['pointerdown', 'pointermove', 'keydown'] as const;
    for (const kind of kinds) document.addEventListener(kind, wake, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const kind of kinds) document.removeEventListener(kind, wake);
    };
  }, []);
  return shown;
}

export function StageDisplay() {
  const state = useEngine((s) => s.state);
  const feed = useFeed((s) => s.state);
  const [fonts, setFonts] = useState(false);
  // The stage display's group: what it shows is that group's settings in the live Look (engine state).
  const [groupId, setGroupId] = useState<string | null>(null);
  const look = groupLookIn(state?.look, groupId);
  const [clockStyle, setClockStyle] = useState<ClockStyle | null>(null);
  // The hall's picture for a layout's audience picture box (Session 51); null with no audience group, which the
  // box says (Session 52), and undefined until said: the box is black alone, never said to have none.
  const [hall, setHall] = useState<HallPicture | null | undefined>(undefined);
  const previews = useMemo(() => networkPreviews(), []);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    void preloadFonts().then(() => {
      setFonts(true);
    });
    const load = () => {
      void api<{ groupId: string | null; clock: unknown; hall?: unknown }>('/api/v1/stage').then((r) => {
        if (!r.ok) return;
        setGroupId(r.groupId);
        setClockStyle(validClockStyle(r.clock));
        // The hall, or null with none; an answer that says neither changes nothing.
        const read = hallPictureSchema.nullable().safeParse(r.hall);
        if (read.success) setHall(read.data);
      });
    };
    onOnline(load);
    onListsChanged((what) => {
      if (what === 'screens') load();
    });
    startFeed();
    const onChange = () => {
      setFullscreen(document.fullscreenElement !== null);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, []);
  const canFullscreen = typeof document.documentElement.requestFullscreen === 'function';
  const buttonShown = useShownAWhile();
  // Drashti stopped (Session 54): black, as its stage screens go, and said plainly (PhoneStopped).
  const stop = useStopFade(state?.stopped);
  return (
    <div className="relative h-dvh w-full bg-black" data-testid="stage-display" data-connection={feed}>
      {state && fonts && !stop.black ? (
        <PlacedInParent content={CANVAS} mode="fit" wholePixels className="absolute inset-0">
          {/* Drashti's way of writing the time (Sessions 31–36, I18N-8), its timers' clocks too. */}
          <ClockStyleContext.Provider value={clockStyle}>
            <PreviewsContext.Provider value={previews}>
              {/* The audience picture box's video, from its own file (alpha.28, a28-phone-4k). */}
              <LiveVideoLinks.Provider value={liveVideoLink}>
                <StageScreen
                  state={state}
                  look={look}
                  canvas={CANVAS}
                  clockStyle={clockStyle}
                  hall={hall}
                  translationGroupId={groupId}
                />
              </LiveVideoLinks.Provider>
            </PreviewsContext.Provider>
          </ClockStyleContext.Provider>
        </PlacedInParent>
      ) : (
        <p className="absolute inset-0 flex items-center justify-center text-2xl text-muted">
          Connecting to Drashti…
        </p>
      )}
      {stop.cover}
      <PhoneStopped />
      {/* The move period's note (alpha.28), out of the way with the Full screen button: a touch brings both back. */}
      <MoveToSecure
        shown={buttonShown}
        className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] max-w-[min(32rem,70vw)]"
      />
      {feed !== 'online' && state && (
        <p
          role="status"
          className="absolute right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] rounded-md bg-warning-bg px-3 py-1 text-base text-warning-fg"
          data-testid="stage-offline"
        >
          Not connected to Drashti: showing the last picture, trying again…
        </p>
      )}
      {/* Clear of a notch, a camera's cut-out and a home bar (alpha.27, ui-phones12), as the page's picture is not; out
          of the way a few seconds after a touch (useShownAWhile). Out of the way is faded where it is and taking no tap,
          and still a button a screen reader finds (VoiceOver and TalkBack move by swipes the page never hears; alpha.27,
          a-hidden23: it was hidden, from screen readers too). It keeps its place, clear of the notch. Any focus brings it
          back in sight and takes a press: the keyboard's, or a screen reader's that moves the focus (never an unseen
          button where it lands). */}
      {canFullscreen && !fullscreen && (
        <button
          type="button"
          onClick={(e) => {
            void enterFullScreen(e.currentTarget, document.documentElement);
          }}
          data-testid="stage-full-screen"
          data-shown={buttonShown ? 'true' : 'false'}
          className={cx(
            'absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] min-h-11 rounded-md border border-line-strong bg-panel-2/80 px-3 text-base text-fg transition-opacity duration-300',
            !buttonShown && 'pointer-events-none opacity-0 focus:pointer-events-auto focus:opacity-100',
          )}
        >
          Full screen
        </button>
      )}
    </div>
  );
}
