import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { ScreenStatus } from '../../../../shared/screens/screens';
import { captionsFor, type CaptionsShown } from '../../../../shared/captions/captions';
import { screensSummary } from '../../../../shared/screens/screens-summary';
import { useEngine } from '../../engine/engine-store';
import { loadMedia, useLibrary, useMedia } from '../../library/list/library-store';
import { usePlaylists } from '../../playlists/panel/playlist-store';
import { usePassageName } from '../../shastra/passage-names';
import { useNodes } from '../../nodes/nodes-store';
import { useScreens } from '../../screens/screens-store';
import { Badge, LiveBadge } from '../../ui/drawing/Badge';
import { cx } from '../../ui/drawing/cx';
import { Music } from '../../ui/drawing/icons';
import { useScreensSaid } from '../../screens/ScreensSaid';
import { Tooltip } from '../../ui/panels/Tooltip';
import { Truncate } from '../../ui/lists/Truncate';
import type { BackgroundLayer, Layers, LiveCursor, SlideLayer } from '../../../../shared/engine/state';
import { lastStep, stepOf } from '../../../../shared/decks/deck-show';
import type { MediaSummary, PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { boxName } from '../pip/pip-store';
import { useTopBarSoundHidden } from '../top-bar/top-bar-fold';
import { somethingLive } from '../../engine/something-live';
import { repeatPlaylistOf } from '../../../../shared/playlists/repeat';
import { useMode } from '../top-bar/mode-store';

/** A deck's slide's click, in words, after "slide N of M" (Session 54, C2): "click 1 of 2", "2 clicks to come". */
export function clickWords(layer: SlideLayer | null | undefined): string {
  const clicks = lastStep(layer?.slide.deck);
  if (!layer || clicks === 0) return '';
  const at = stepOf(layer);
  return at === 0
    ? ` · ${String(clicks)} ${clicks === 1 ? 'click' : 'clicks'} to come`
    : ` · click ${String(at)} of ${String(clicks)}`;
}

/**
 * Whether a picture, video, sound or video input row put up from a playlist is still up (Session 56: LIVE shows one
 * thing at a time): its picture or input as the background, its sound on the audio layer. Black-out or the Wallpaper
 * going on takes a video off, and a clear or Clear all takes any of them off: LIVE's line then says the row was cleared,
 * never that it is live beside the cover. The row not known here (its playlist not open): a picture or a sound is up.
 */
export function itemStillUp(item: PlaylistItemInfo | undefined, layers: Layers | null | undefined): boolean {
  if (!layers) return false;
  const bg = layers.background;
  if (item?.kind === 'media')
    return item.media === 'audio'
      ? layers.audio?.mediaId === item.mediaId
      : bg?.kind === 'media' && bg.mediaId === item.mediaId;
  if (item?.kind === 'input') return bg?.kind === 'input' && bg.name === item.name;
  return bg !== null || layers.audio !== null;
}

const NO_STATUS: ScreenStatus[] = [];

/** What LIVE's line in the top bar is told: the show's place and layers, and the names this window knows. */
export interface LiveLineFacts {
  live: LiveCursor | null | undefined;
  layers: Layers | null | undefined;
  /** The live presentation's name: the library's, a Shastra passage's reference, or a Repeat's playlist. */
  presentation: string | undefined;
  /** The playlist row the show is at, when its playlist is open. */
  item: PlaylistItemInfo | undefined;
  /** Media's files, as this window has read them (none yet: a picture or video is named by its kind). */
  media: readonly MediaSummary[];
  /** The name of the timer up for the audience, when one is and this window knows it (topbar). */
  timer?: string | undefined;
  /** A public live caption band is up; stage-only speech never counts. No recognised words enter this line. */
  captions?: boolean;
}

/** LIVE's line: its LIVE badge (or Off) and its words. */
export interface LiveLine {
  onAir: boolean;
  text: string;
}

/** The stream's public caption band counts like a stream-only lower third; stage-only translation-wait words do not. */
export function liveCaptionsShown(captions: CaptionsShown | null | undefined): boolean {
  return captionsFor(captions, 'stream') !== null;
}

/** A background up, in words: its kind and its name (a file's as Media names it, when this window knows it). */
function backgroundName(background: BackgroundLayer, media: readonly MediaSummary[]): string {
  switch (background.kind) {
    case 'color':
      return 'Background colour';
    case 'media': {
      const kind = background.media === 'video' ? 'Video' : 'Picture';
      const name = media.find((m) => m.id === background.mediaId)?.name;
      return name === undefined ? kind : `${kind} · ${name}`;
    }
    case 'input':
      return `Video input · ${background.name}`;
  }
}

/** How many, in words: "2 messages". */
const howMany = (n: number, one: string) => `${String(n)} ${one}s`;

/**
 * Everything up on the audience screens, the stream or the hall's sound, in words, in this order: the background, the
 * picture-in-picture box, the lower third, the audience's timer, the messages, the audio (topbar: before, only the
 * background and the box); null with none of those. A slide is not among them: the line names it.
 */
function upWords(layers: Layers, media: readonly MediaSummary[], timer: string | undefined): string | null {
  const third = layers.lowerThird?.lines.map((l) => l.trim()).find((l) => l !== '');
  const parts = [
    ...(layers.background ? [backgroundName(layers.background, media)] : []),
    ...(layers.pip ? [`Picture in picture · ${boxName(layers.pip.source, media)}`] : []),
    // One for the stream alone is broadcast, so it is said too (the owner's delegate's answer).
    ...(layers.lowerThird ? [third === undefined ? 'Lower third' : `Lower third · ${third}`] : []),
    ...(layers.timer ? [timer === undefined ? 'Timer' : `Timer · ${timer}`] : []),
    ...(layers.messages.length === 1
      ? [`Message · ${layers.messages[0]?.text ?? ''}`]
      : layers.messages.length > 1
        ? [howMany(layers.messages.length, 'message')]
        : []),
    // Its title is beside the line (the audio status), so the line says only that it is the audio.
    ...(layers.audio ? [layers.audio.pausedAtMs === undefined ? 'Audio' : 'Audio · paused'] : []),
  ];
  return parts.length > 0 ? parts.join(', ') : null;
}

/** The line with nothing live: always drawn whole in the top bar (the lead's ruling of 16 Dec 2026; top-bar-fold.ts). */
export const NOTHING_LIVE = 'Nothing live';

/**
 * LIVE's line in the top bar: whether something is live (its LIVE badge, or Off) and what, in words.
 * A timer up alone first (Session 50), then the presentation's slide the show is at (said cleared once it is), then a
 * playlist's picture, video, sound or video input row (Session 56). Since uitop (alpha.24) its badge is the only LIVE
 * said in words; since topbar (alpha.24, the a25 list's item 4) it is LIVE whenever anything is on the audience
 * screens, the stream or the hall's sound (somethingLive, plus a public caption band). What is up that the line does
 * not name, it names after it:
 * anything up alone, or under the show's place cleared. With everything cleared it says Off and "Cleared: <the place>",
 * never "Live:" beside Off (item 32). Never LIVE for the wallpaper shown with nothing up, nor Black-out alone.
 */
export function liveLine({
  live,
  layers,
  presentation,
  item,
  media,
  timer,
  captions = false,
}: LiveLineFacts): LiveLine {
  const slideShown = layers?.slide !== null;
  // A timer up alone in the slide's place (Session 50): named instead of the slide the show is at.
  const timerAlone = layers?.slide?.timer?.name ?? null;
  const itemUp = itemStillUp(item, layers);
  // The show's place, when the line names one, and whether it was cleared.
  let place: string | null = null;
  let cleared = false;
  if (timerAlone !== null) place = `Timer · ${timerAlone}`;
  else if (live?.presentationId && live.slideIndex !== null) {
    // A deck's slide's click (Session 54, C2).
    const at =
      live.goneAt === undefined
        ? `slide ${String(live.slideIndex + 1)} of ${String(live.slideCount)}`
        : 'a slide taken out since';
    place = `${presentation ?? 'presentation'} · ${at}${slideShown ? clickWords(layers?.slide) : ''}`;
    cleared = !slideShown;
  } else if (live?.playlist) {
    place = item?.label ?? 'playlist item';
    cleared = !itemUp;
  }
  const up = (layers ? somethingLive(layers) : false) || captions;
  const onAir =
    up ||
    timerAlone !== null ||
    Boolean(live?.presentationId && slideShown) ||
    Boolean(live?.playlist && !live.presentationId && itemUp);
  // What is up that the line does not name (a slide up without a place in a presentation: "Slide").
  const more = () => {
    const words = layers ? upWords(layers, media, timer) : null;
    if (captions) return words === null ? 'Captions' : `${words}, Captions`;
    return words ?? 'Slide';
  };
  if (place === null) return { onAir, text: up ? `Live: ${more()}` : NOTHING_LIVE };
  if (!cleared) return { onAir, text: `Live: ${place}` };
  return { onAir, text: onAir ? `Live: ${place} (cleared) · ${more()}` : `Cleared: ${place}` };
}

/**
 * A badge in LIVE's room: the room's whole width, its word in the middle; as tall as the states beside it (ON AIR, REC,
 * No sound and the network's badge: 20 px lines, 22 px with their border), not a row's 18 px badge (alpha.28 UI pass,
 * P1: audit topbar T2, as Simple Mode's own badge since alpha.27). Important, as it is the same property as the badge's.
 */
export const BADGE_IN_ROOM = 'col-start-1 row-start-1 justify-center leading-5!';

/** What is on the screens, in words: the header says it at all times. */
/**
 * The live line's words (what is live, or "Nothing live"), always in one Tooltip, so the line is never drawn anew as the
 * audio starts or stops: aria-live would read it all again and a resting pointer lose its tip (sc-trproof's review of
 * b332d42842). The tooltip shows only while the sound's part beside the line has given way (top-bar-fold.ts), as its
 * owner draws it, with the sound's name after the line's words; then the line has no system title beside it, so two
 * tips never disagree.
 */
export function LiveLineWords({
  text,
  onAir,
  audio,
  soundHidden,
  badgeShown = false,
}: {
  text: string;
  onAir: boolean;
  /** The sound up on the audio layer ('' unnamed), or null. */
  audio: string | null;
  soundHidden: boolean;
  badgeShown?: boolean;
}): ReactElement {
  const tip = audio !== null && soundHidden;
  const words = badgeShown && onAir ? text.replace(/^Live: /, '') : text;
  return (
    <Tooltip
      content={audio === null ? words : `${words} · ${audio || 'Audio'}`}
      shows={tip}
      side="bottom"
      className="flex min-w-0"
    >
      {/* In the arranged top bar a live line (anything but "Nothing live") shortens before tools fold, keeping at least
          the room "Nothing live" takes, its full words in its title or its tooltip (top-bar-fold.ts; the lead's ruling
          of 16 Dec 2026). Which slide it is stays whole. */}
      <Truncate
        text={words}
        parts={words.split(/(?= · slide \d+ of \d+$)/u)}
        systemTip={!tip}
        className={cx('font-medium', !onAir && 'text-muted')}
        data-testid="live-text"
        data-top-shortens={text === NOTHING_LIVE ? undefined : NOTHING_LIVE}
      />
    </Tooltip>
  );
}

/** How soon after a change the next one waits, and how long it must then stay as it is to be said. */
const LATELY_MS = 1000;
const AT_REST_MS = 600;

/**
 * The live line as a screen reader says it, whole at each change (alpha.31): what covers the screens first (Black-out,
 * the Wallpaper), and what is under it again as it goes off, which nothing said. At once; but Next pressed several times
 * says the first slide and then the one it stopped at, not each in turn long after.
 */
export function LiveSaid({ words }: { words: string }) {
  const [said, setSaid] = useState(words);
  const last = useRef(-Infinity);
  useEffect(() => {
    if (words === said) return;
    const now = performance.now();
    const say = setTimeout(() => setSaid(words), now - last.current < LATELY_MS ? AT_REST_MS : 0);
    last.current = now;
    return () => clearTimeout(say);
  }, [words, said]);
  return (
    <span className="sr-only" data-testid="live-said">
      {said}
    </span>
  );
}

export function LiveStatus() {
  const live = useEngine((s) => s.state?.live);
  const blackout = useEngine((s) => s.state?.blackout ?? false);
  const wallpaper = useEngine((s) => s.state?.wallpaper ?? false);
  const audio = useEngine((s) => s.state?.layers.audio?.title ?? null);
  // Whether the sound's part beside the line has given way (top-bar-fold.ts): the line's tooltip then has its name.
  const soundHidden = useTopBarSoundHidden((s) => s.hidden);
  const name = useLibrary((s) => s.presentations.find((p) => p.id === live?.presentationId)?.name);
  // A Shastra passage is not in the library's list: its reference instead.
  const passage = usePassageName(live?.presentationId);
  // Nor are Repeat Slides' slides (`repeat:<playlistId>`): its playlist's name, going round or stopped with its slide
  // left up (Session 55: it said "presentation").
  const repeatName = usePlaylists((s) => {
    const playlistId = live?.presentationId ? repeatPlaylistOf(live.presentationId) : null;
    return playlistId === null ? undefined : s.tree.find((n) => n.id === playlistId)?.name;
  });
  const repeating = useEngine((s) => s.state?.repeat?.name);
  // A picture, video or sound from a playlist: its name, when that playlist is open; and whether it is still up
  // (Session 56: a cover going on takes a video off).
  const item = usePlaylists((s) => s.items.find((i) => i.id === live?.playlist?.itemId));
  const layers = useEngine((s) => s.state?.layers);
  // A file up is named as Media names it (livesay): its list read once, when one is up and this window has not yet.
  const media = useMedia((s) => s.media);
  const mediaLoaded = useMedia((s) => s.loaded);
  const fileUp = layers?.background?.kind === 'media' || layers?.pip?.source.kind === 'media';
  // The audience's timer up, by its name (topbar).
  const timer = useEngine((s) => {
    const id = s.state?.layers.timer?.timerId;
    return id === undefined ? undefined : s.state?.timers.find((t) => t.id === id)?.name;
  });
  // Only band presence is needed here; the line uses a generic label while speech changes.
  const captions = useEngine((s) => liveCaptionsShown(s.state?.captions));
  useEffect(() => {
    if (fileUp && !mediaLoaded) void loadMedia();
  }, [fileUp, mediaLoaded]);
  const { onAir, text } = liveLine({
    live,
    layers,
    presentation: name ?? passage ?? repeatName ?? repeating,
    item,
    media,
    timer,
    captions,
  });
  // LIVE's badge and Off's in one room, the wider one's (topbar): the other is held there unseen and unread, after the
  // one shown, so what is live starts at the same place whichever is said and nothing beside it moves.
  const shown = onAir ? (
    <LiveBadge className={BADGE_IN_ROOM} />
  ) : (
    <Badge className={BADGE_IN_ROOM}>Off</Badge>
  );
  const held = onAir ? <Badge className={BADGE_IN_ROOM}>Off</Badge> : <LiveBadge className={BADGE_IN_ROOM} />;
  return (
    <div
      className="flex min-w-0 items-center gap-2 text-sm"
      data-testid="live-status"
      data-on-air={onAir || undefined}
      aria-live="polite"
    >
      <span aria-hidden="true" className="inline-grid shrink-0" data-live-badge-room="">
        {shown}
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 grid">
          {held}
        </span>
      </span>
      {/* Said by LiveSaid, below; these are the same, seen. */}
      <span aria-hidden="true" className="flex min-w-0">
        <LiveLineWords text={text} onAir={onAir} audio={audio} soundHidden={soundHidden} badgeShown />
      </span>
      {blackout && (
        <span aria-hidden="true" className="flex shrink-0">
          <Badge tone="live">Black-out</Badge>
        </span>
      )}
      {audio !== null && (
        // In the arranged top bar the sound's part gives way wholly before any tool folds, its name then in the line's own
        // tooltip and still read with the line by screen readers (data-header-sound-hidden; top-bar-fold.ts; the lead's
        // ruling of 16 Dec 2026), so the audio going live moves no chip. The window's own tooltip, not the system's
        // (alpha.28 UI pass, P1: audit topbar S3), its wrapper shrinking as the sound's name did before it had one.
        <span aria-hidden="true" className="flex min-w-0" data-top-sound="">
          <Tooltip content="On the audio layer" side="bottom" className="flex min-w-0">
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted" data-testid="audio-status">
              <Music size={14} aria-hidden="true" className="shrink-0" />
              <Truncate text={audio || 'Audio'} data-top-shortens={NOTHING_LIVE} />
            </span>
          </Tooltip>
        </span>
      )}
      <LiveSaid
        words={[blackout ? 'Black-out' : wallpaper ? 'Wallpaper' : '', text, audio ?? '']
          .filter(Boolean)
          .join('. ')}
      />
    </div>
  );
}

/**
 * The screens' summary in the top bar (alpha.28.1, the owner's "also remove this line from bottom": the status bar went):
 * in Screens' own icon's place, how many screens show, in a pill, in the danger or warning colours while one is in
 * trouble or while the screens said there is no Stage screen. The whole sentence is its name and tooltip, as in the bar;
 * it opens the screens dashboard, as there, and is the window's way to it. As tall as the group's buttons (32 px), its
 * pill 24 px inside it.
 */
export function ScreensSummary({ onOpen, card = false }: { onOpen: () => void; card?: boolean }) {
  const simple = useMode((state) => state.mode === 'simple');
  const status = useScreens((s) => s.snapshot?.status) ?? NO_STATUS;
  const { text, tone: own } = screensSummary(status);
  const open = useNodes((s) => s.dashboard);
  const noStage = useScreensSaid((s) => s.said.some((line) => line.kind === 'no-stage'));
  const tone = own === 'muted' && noStage ? 'warning' : own;
  const showing = status.filter((s) => s.state === 'showing' && s.restarts === undefined).length;
  return (
    <Tooltip content={`${text} · Open the screens dashboard`} describes={false} side="bottom" pointer={!card}>
      <button
        type="button"
        onClick={onOpen}
        aria-description="Open the screens dashboard"
        aria-label={text}
        // It answers the pointer and a press (alpha.28 UI pass, P1: audit topbar S4, S5; layout-topbar.css).
        data-bar-answer={tone === 'muted' ? 'quiet' : tone}
        data-tone={tone}
        data-follow-row31=""
        data-card={card ? 'count' : undefined}
        data-chosen={open ? '' : undefined}
        className={cx(
          'inline-flex h-8',
          // Reserve the plural count's room too:1 screen must not move the control compared with0/2 screens.
          simple ? 'min-w-20' : 'min-w-6',
          'shrink-0 items-center justify-center rounded-md',
        )}
        data-testid="screens-summary"
      >
        <span className="sr-only">{text}</span>
        <span
          aria-hidden="true"
          className={cx(
            'inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums',
            tone === 'danger'
              ? 'bg-danger-bg text-danger-fg'
              : tone === 'warning'
                ? 'bg-warning-bg text-warning-fg'
                : 'bg-header-field/25 text-on-header',
          )}
        >
          {showing}
          {simple ? ` ${showing === 1 ? 'screen' : 'screens'}` : ''}
        </span>
      </button>
    </Tooltip>
  );
}
