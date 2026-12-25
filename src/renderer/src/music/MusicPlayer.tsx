import { useMemo, useRef } from 'react';
import { musicLeftMs } from '../../../shared/playlists/playlist-playback';
import type { MusicPlaylist } from '../../../shared/video-and-sound/music';
import { wallAhead } from '../../../shared/messages-and-timers/wall-clock';
import { useEngine } from '../engine/engine-store';
import { useShowBesideMusic } from '../engine/show-on';
import { barNow, playingRows } from '../markers/playing-rows';
import { SkipButtons } from '../markers/SkipButtons';
import { skipsOf } from '../markers/skips';
import { dispatch as dispatchCommand } from '../operator/actions';
import { useMode } from '../operator/top-bar/mode-store';
import { useNow } from '../render/timer/useNow';
import { Button, IconButton } from '../ui/buttons/Button';
import { chunk31 } from '../ui/chunk';
import { ConsoleIcon30 } from '../ui/buttons/ConsoleButtonPaint';
import {
  CassetteTape,
  Disc3,
  FadeOut,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
} from '../ui/drawing/icons';
import { usePersistentState } from '../ui/panels/persist';
import { Tooltip } from '../ui/panels/Tooltip';
import { Truncate } from '../ui/lists/Truncate';
import { musicAction } from './music-store';
import { MUSIC_ROW, PLAY_WORDS, wordsHidden } from './play-words';
import { playedShare } from './tape';
import { TrackBar } from './TrackBar';
import type { Deck } from './PlayerPicture';
import './music-player.css';

/*
 * The music's player (alpha.31, the owner's king-like look): what plays now in a card of its own, a cassette or a record
 * as the operator likes it, with the song's name, its list and its time on the label and the keys in its foot. The card
 * stands there with nothing playing too, as high as it is, so nothing under it moves as music starts. In a tool drawer too
 * short for the picture it is three lines: the name, the time and the keys (music-player.css).
 *
 * It turns only while the song truly sounds, and never beside anything the hall sees (show-on.ts): in a sabha only its
 * time counts.
 */

/** What the audio layer is playing from an audio playlist, if anything. */
export function useMusicPlaying() {
  return useEngine((s) => {
    const a = s.state?.layers.audio;
    return a?.music ? a : null;
  });
}
type MusicPlaying = NonNullable<ReturnType<typeof useMusicPlaying>>;

/** The cassette and the record are code of their own, read as the panel is first opened. */
const Picture = chunk31(() => import('./PlayerPicture')).part((code) => code.PlayerPicture);
const isDeck = (v: unknown): v is Deck => v === 'cassette' || v === 'record';

const dispatch = (type: 'pauseMusic' | 'resumeMusic' | 'musicNext' | 'musicPrevious') =>
  window.drashti.engine.dispatch({ type });

/** `shown` is null only while a song goes on whose list is gone (Oops brought it back). */
export function MusicPlayer({ shown, listName }: { shown: MusicPlaylist | null; listName: string | null }) {
  const pro = useMode((s) => s.mode === 'pro');
  const playing = useMusicPlaying();
  const calm = useShowBesideMusic();
  const [deck, setDeck] = usePersistentState<Deck>('music-deck', 'cassette', isDeck);
  const isShownPlaying = shown !== null && playing?.music?.playlistId === shown.id;
  const paused = playing?.pausedAtMs !== undefined;
  const run = playing?.music;
  return (
    <div
      className="music-player"
      data-testid="music-player"
      data-deck={deck}
      data-state={!playing ? 'rest' : paused ? 'paused' : 'playing'}
      // Something is up beside the music: the picture stands still (player-picture.css).
      data-calm={calm ? '' : undefined}
    >
      <div className="music-label">
        <div className="music-names">
          {playing ? (
            <p className="flex items-center gap-1.5" role="status" data-testid="music-now">
              <ConsoleIcon30 icon={paused ? Pause : Play} size={12} />
              <Truncate
                text={`${paused ? 'Paused: ' : ''}${playing.title}`}
                className="min-w-0 flex-1 text-sm font-medium"
              />
            </p>
          ) : (
            <p className="text-sm font-medium" data-testid="music-rest">
              Nothing plays
            </p>
          )}
          <p className="music-from text-xs text-muted tabular-nums" data-testid="music-from">
            {run
              ? `${listName ?? run.name}\u00a0· ${String(run.index + 1)}\u00a0of\u00a0${String(run.tracks.length)}`
              : 'Press Play, or Add sounds… below'}
          </p>
        </div>
        <PlayingPicture deck={deck} />
        {/* The track's time bar (Session 54), its elapsed time and time left: a click or a drag moves it. */}
        {playing ? <TrackBar /> : <span className="music-no-time" aria-hidden="true" />}
      </div>
      <div className="music-foot">
        {shown && <PlayKeys shown={shown} playing={isShownPlaying} paused={paused} />}
        <div className="music-last">
          <span className="min-w-0 flex-1 text-xs text-muted">
            {playing && shown && !isShownPlaying ? (
              <Truncate text={`Play starts “${shown.name}”`} data-testid="music-play-starts" />
            ) : (
              pro && playing && isShownPlaying && <MusicEndsAt playlist={shown} playing={playing} />
            )}
          </span>
          <Button
            size="sm"
            variant="ghost"
            icon={FadeOut}
            // A show control: the hall's sound goes down at once, and it never moves. It is Clear audio's own press
            // (F5), so the sound fades and Oops brings it back.
            instant
            disabled={!playing}
            title="The music fades and stops (Clear audio). Oops brings it back"
            data-testid="music-fade-out"
            onClick={() => void dispatchCommand({ type: 'clearLayer', layer: 'audio' })}
          >
            Fade out
          </Button>
          <IconButton
            size="sm"
            icon={deck === 'cassette' ? Disc3 : CassetteTape}
            label={deck === 'cassette' ? 'Show a record instead' : 'Show a cassette instead'}
            data-testid="music-deck"
            onClick={() => {
              setDeck(deck === 'cassette' ? 'record' : 'cassette');
            }}
          />
        </div>
      </div>
    </div>
  );
}

/** The picture, as far on as the song is (tape.ts): asked once a second, drawn anew once in a while. */
function PlayingPicture({ deck }: { deck: Deck }) {
  const state = useEngine((s) => s.state);
  const track = useMemo(() => playingRows(state).find((r) => r.playing.track)?.playing, [state]);
  const shareAt = (at: number) => (track ? playedShare(barNow(track, at)) : 0);
  const now = useNow(1000, (at) => String(shareAt(at)), track !== undefined);
  return <Picture deck={deck} share={shareAt(now)} />;
}

/**
 * One row (Session 51): previous, Play or Pause, next, Back 15 s and Forward 15 s, then loop and shuffle. It fits the live
 * column at 1024 wide beside the tool rail: where the row is narrower than it is with Play's or Pause's words, the button is
 * its icon (play-words.ts, MUSIC_ROW). Dragged narrower still, loop and shuffle go to a line of their own first.
 */
function PlayKeys({ shown, playing, paused }: { shown: MusicPlaylist; playing: boolean; paused: boolean }) {
  const skips = useEngine((s) => skipsOf(s.state, 'music'));
  // Play's or Pause's words in the row: the tooltip only while they are hidden (play-words.ts).
  const playWords = useRef<HTMLSpanElement>(null);
  return (
    <div
      className={`${MUSIC_ROW} flex flex-wrap items-center gap-1`}
      role="group"
      aria-label="Play the music"
    >
      <IconButton
        icon={SkipBack}
        label="Previous track"
        // Show controls (alpha.24): what the hall hears changes at once, and they never move.
        instant
        disabled={!playing}
        onClick={() => void dispatch('musicPrevious')}
      />
      {/* Play or Pause, the largest: its words where the row has their room, else its icon in a square, named by its
          label and its tooltip (shown only then) as previous and next are (play-words.ts). */}
      {playing && !paused ? (
        <Tooltip content="Pause" describes={false} onlyWhen={() => wordsHidden(playWords.current)}>
          <Button
            size="lg"
            variant="secondary"
            icon={Pause}
            instant
            aria-label="Pause"
            className={PLAY_WORDS.Pause.square}
            data-testid="music-pause"
            onClick={() => void dispatch('pauseMusic')}
          >
            <span ref={playWords} className={PLAY_WORDS.Pause.words}>
              Pause
            </span>
          </Button>
        </Tooltip>
      ) : (
        <Tooltip content="Play" describes={false} onlyWhen={() => wordsHidden(playWords.current)}>
          <Button
            size="lg"
            variant="secondary"
            icon={Play}
            instant
            aria-label="Play"
            className={PLAY_WORDS.Play.square}
            data-testid="music-play"
            disabled={shown.tracks.length === 0}
            onClick={() =>
              void (playing
                ? dispatch('resumeMusic')
                : musicAction(() => window.drashti.music.play(shown.id)))
            }
          >
            <span ref={playWords} className={PLAY_WORDS.Play.words}>
              Play
            </span>
          </Button>
        </Tooltip>
      )}
      <IconButton
        icon={SkipForward}
        label="Next track"
        instant
        disabled={!playing}
        onClick={() => void dispatch('musicNext')}
      />
      {/* Back 15 s, Forward 15 s (Session 50) for the track playing: icons named by their tooltips, as previous and
          next are (with their words, the row would not fit). */}
      <div
        className="flex items-center gap-1"
        role="group"
        aria-label="Move in the track playing"
        data-testid="music-skips"
      >
        <SkipButtons layer="audio" shown={playing ? skips : null} compact />
      </div>
      <span className="ml-auto flex items-center gap-1">
        <OptionToggle playlist={shown} option="loop" />
        <OptionToggle playlist={shown} option="shuffle" />
      </span>
    </div>
  );
}

function OptionToggle({ playlist, option }: { playlist: MusicPlaylist; option: 'loop' | 'shuffle' }) {
  const on = playlist[option];
  return (
    <IconButton
      icon={option === 'loop' ? Repeat : Shuffle}
      label={
        option === 'loop'
          ? on
            ? 'Going round again at the end (press to stop at the end)'
            : 'Stops at the end (press to go round again)'
          : on
            ? 'Shuffled (press to play in order, from the next Play)'
            : 'In order (press to shuffle, from the next Play)'
      }
      size="sm"
      aria-pressed={on}
      data-testid={`music-${option}`}
      className={on ? 'text-accent' : 'text-muted'}
      onClick={() =>
        void musicAction(() =>
          window.drashti.music.setOptions(playlist.id, {
            loop: option === 'loop' ? !on : playlist.loop,
            shuffle: option === 'shuffle' ? !on : playlist.shuffle,
          }),
        )
      }
    />
  );
}

/** Ends at uses the run’s kept order, never a newly drawn shuffle. */
function MusicEndsAt({ playlist, playing }: { playlist: MusicPlaylist; playing: MusicPlaying }) {
  const now = useNow(1000);
  const left = musicLeftMs(playing, playlist, now);
  if (playing.music?.loop) return <p data-testid="music-ends-at">Goes round</p>;
  if (left === null || left <= 0) return null;
  const end = now + wallAhead() + left;
  return (
    <p data-testid="music-ends-at" data-ends-at={Math.round(end)}>
      Ends at {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(end)}
    </p>
  );
}
