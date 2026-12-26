import { useEffect, useLayoutEffect, useRef } from 'react';
import type { StreamStatus } from '../../../shared/stream/stream';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { DialogAsk } from '../help/WhatIsThis';
import { GroupLanguages } from '../screens/GroupLanguages';
import { connectScreens, useScreens } from '../screens/screens-store';
import { Tooltip } from '../ui/panels/Tooltip';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { Dialog } from '../ui/dialogs/Dialog';
import { Camera, Mic, ScreenShare, Settings } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { SectionTitle } from '../ui/panels/Panel';
import { Loading } from '../ui/panels/States';
import { LAYOUT_SHOWS, LayoutSwitch } from './LayoutSwitch';
import { type LevelSource, usePreview } from './preview';
import { OnAirControls, RecordingControls } from './StreamControls';
import { closeStreamPanel, loadProfiles, useStream } from './stream-store';

/*
 * The Stream panel: the Program's live preview, the sound level, the layout
 * and languages, and (from the controls below it) going live and recording.
 * A sheet on the right, beside the show, like Screens. The layout, camera,
 * sound and languages are the same settings as YouTube's card in Screens
 * (Session 26): a change in either shows in the other.
 */

/**
 * The Program picture's most height: the window's less 17 rem (272 px), the room above it (the panel's header, the
 * body's padding and Program's title: 124 px) and under it to the foot of On air's line under Go live… (the meter, On
 * air's title, the 40 px button and its line: 132 px), with 16 px to spare.
 */
const PROGRAM_MAX_HEIGHT = 'max-h-[calc(100vh_-_17rem)]';

/**
 * The level's fill in Windows' contrast themes (forced colours): a background alone, which the system paints in the
 * theme's Canvas, so the meter stood empty while its words said "Too loud" (alpha.27, ui-top11's A pass). Kept out of
 * that and filled with the theme's highlight, as a progress bar's is (ui/numbers/progress-forced-colors.css); its edge is
 * already the theme's (a border).
 */
const FORCED_FILL = 'forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none';

/** The level in words: above 0 dB the sound is clipped (too loud from the mixer). */
const levelWords = (db: number) => (db <= -60 ? 'Silent' : db > 0 ? 'Too loud' : `${Math.round(db)} dB`);

/** How the meter shows a level: its fill, colour, words and their colour. */
function meterLook(db: number) {
  const shown = Math.max(-60, Math.min(0, db));
  return {
    shown,
    fill: `${String(((shown + 60) / 60) * 100)}%`,
    bar: cx('h-full', db > -3 ? 'bg-danger' : db > -12 ? 'bg-warning' : 'bg-success', FORCED_FILL),
    words: levelWords(db),
    wordsClass: cx('w-16 text-right text-xs tabular-nums', db > 0 ? 'text-danger-fg' : 'text-muted'),
  };
}

/**
 * The stream's sound, from silence (-60 dB and below) to full (0 dB). It follows the level itself, through
 * refs, never as React state (Sessions 31–36, PERF-5a): ten reports a second would draw it all again.
 */
function LevelMeter({ level }: { level: LevelSource }) {
  const meter = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const first = meterLook(level.db());
  useLayoutEffect(() => {
    const show = (db: number) => {
      const look = meterLook(db);
      meter.current?.setAttribute('aria-valuenow', String(Math.round(look.shown)));
      meter.current?.setAttribute('aria-valuetext', look.words);
      meter.current?.setAttribute('data-db', String(Math.round(db)));
      if (bar.current) {
        bar.current.className = look.bar;
        bar.current.style.width = look.fill;
      }
      if (words.current) {
        words.current.className = look.wordsClass;
        words.current.textContent = look.words;
      }
    };
    show(level.db());
    return level.listen(show);
  }, [level]);
  return (
    <div className="flex items-center gap-2">
      <Mic size={14} aria-hidden="true" className="shrink-0 text-muted" />
      <div
        ref={meter}
        role="meter"
        aria-label="Sound level"
        aria-valuemin={-60}
        aria-valuemax={0}
        aria-valuenow={Math.round(first.shown)}
        aria-valuetext={first.words}
        data-testid="stream-level"
        data-db={Math.round(level.db())}
        className="relative h-2.5 flex-1 overflow-hidden rounded-full border border-line-strong bg-panel-3"
      >
        <div ref={bar} className={first.bar} style={{ width: first.fill }} />
      </div>
      <span ref={words} className={first.wordsClass}>
        {first.words}
      </span>
    </div>
  );
}

const cameraWords: Record<StreamStatus['inputs']['camera'], string> = {
  none: 'No camera chosen',
  starting: 'Starting…',
  on: 'On',
  missing: 'Not connected',
  blocked: 'Not allowed',
  failed: 'Would not start',
};

function Inputs({ status }: { status: StreamStatus }) {
  const rows = [
    { label: 'Camera', name: status.chosen.camera?.label, state: status.inputs.camera, icon: Camera },
    { label: 'Sound input', name: status.chosen.sound?.label, state: status.inputs.sound, icon: Mic },
  ];
  return (
    <ul className="space-y-1 text-sm" data-testid="stream-inputs">
      {rows.map((r) => {
        const Icon = r.icon;
        const good = r.state === 'on';
        const none = r.state === 'none';
        return (
          <li key={r.label} className="flex items-center gap-2">
            <Icon size={14} aria-hidden="true" className="shrink-0 text-muted" />
            <span className="w-24 shrink-0 text-muted">{r.label}</span>
            <span className="min-w-0 flex-1 truncate text-fg">{r.name ?? 'None'}</span>
            <span
              className={cx(
                'shrink-0 text-xs',
                good ? 'text-success-fg' : none ? 'text-faint' : 'text-warning-fg',
              )}
              data-testid={`stream-${r.label === 'Camera' ? 'camera' : 'sound'}-state`}
            >
              {r.state === 'none' && r.label === 'Sound input'
                ? 'No sound input chosen'
                : cameraWords[r.state]}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The stream's languages for a kirtan's words (as on YouTube's card in Screens). */
function StreamLanguages() {
  const group = useScreens((s) => s.snapshot?.groups.find((g) => g.role === 'stream') ?? null);
  useEffect(() => {
    connectScreens();
  }, []);
  if (!group) return null;
  return (
    <section className="space-y-2" data-testid="stream-languages">
      <SectionTitle>Languages</SectionTitle>
      <GroupLanguages groupId={group.id} role="stream" />
    </section>
  );
}

export function StreamPanel() {
  const status = useStream((s) => s.status);
  const profiles = useStream((s) => s.profiles);
  const error = useStream((s) => s.error);
  const previewCanvas = useRef<HTMLCanvasElement | null>(null);
  const preview = usePreview(previewCanvas);
  useEffect(() => {
    void loadProfiles();
  }, []);
  const profile = profiles?.profiles.find((p) => p.id === profiles.activeId) ?? null;
  const preset = profile ? STREAM_PRESETS[profile.preset] : null;
  return (
    <Dialog
      title="Stream"
      subtitle="What goes to YouTube: the camera or the slides."
      placement="right"
      size="lg"
      onClose={closeStreamPanel}
      closeLabel="Close stream"
      bodyClassName="space-y-5"
      testId="stream-panel"
      headerActions={
        <>
          {/* Its ? (alpha.27, ui-top11: from beside the top bar's Stream), with Help on: the manual at the stream. */}
          <DialogAsk topic="stream" />
          {/* The stream's picture in a window of its own, for Zoom's Share Screen (Session 48). */}
          {/* The app's own tip, not the computer's grey one (X5). */}
          <Tooltip content="The stream’s picture in a window of its own, for Zoom to share">
            <Button
              icon={ScreenShare}
              data-testid="open-zoom-window"
              onClick={() => void window.drashti.zoom.open()}
            >
              Window for Zoom…
            </Button>
          </Tooltip>
          <Button
            icon={Settings}
            data-testid="open-stream-settings"
            onClick={() => {
              useStream.setState({ settingsOpen: true });
            }}
          >
            Stream settings
          </Button>
        </>
      }
    >
      {error && (
        <Notice tone="danger" onDismiss={() => useStream.setState({ error: null })}>
          {error}
        </Notice>
      )}
      <section className="space-y-2">
        <SectionTitle>The stream’s picture</SectionTitle>
        <div
          // No taller than leaves On air's first lines in view as the panel opens: Go live… (or End the stream…), what
          // it says beside it, and the line under it (alpha.27, ui-top11's A pass: at 1024 × 645 the picture filled the
          // panel and they were all under it; at 1280 × 720 the line was cut). The picture keeps its shape inside, as
          // the canvas is drawn whole (object-contain). From 752 px tall the 896 px sheet's 480 px picture fits, as
          // before.
          className={`relative aspect-video w-full ${PROGRAM_MAX_HEIGHT} overflow-hidden rounded-lg border border-line-strong bg-black`}
          data-a11y-picture
        >
          <canvas
            ref={previewCanvas}
            role="img"
            aria-label="What the stream shows now"
            data-testid={preview.hasFrame ? 'stream-preview' : undefined}
            className="h-full w-full object-contain"
          />
          {!preview.hasFrame && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loading label="Starting the stream’s picture…" immediate />
            </div>
          )}
          {/* The words lie at its foot; over them, why the rest of it is black, and what to do. */}
          {preview.hasFrame && status?.layout === 'camera' && profile?.camera === null && (
            <div
              className="absolute inset-x-4 top-1/3 text-center text-sm text-white/80"
              data-testid="stream-no-camera"
            >
              No camera is chosen. Choose one below, under Camera and sound.
            </div>
          )}
        </div>
        <LevelMeter level={preview.level} />
      </section>
      {status ? (
        <>
          <OnAirControls status={status} />
          <RecordingControls status={status} />
          <section className="space-y-2">
            <SectionTitle>Layout</SectionTitle>
            <LayoutSwitch layout={status.layout} />
            <p className="text-xs text-muted" data-testid="stream-shows">
              {LAYOUT_SHOWS[status.layout]}
            </p>
          </section>
          <StreamLanguages />
          <section className="space-y-2">
            <SectionTitle>Camera and sound</SectionTitle>
            <Inputs status={status} />
            {status.inputs.message && <Notice tone="warning">{status.inputs.message}</Notice>}
            {profile && preset && (
              <p className="text-xs text-muted" data-testid="stream-profile">
                Profile: <bdi>{profile.name}</bdi> · {preset.label} ({preset.height}p,{' '}
                {preset.videoKbps / 1000} Mbps)
              </p>
            )}
          </section>
        </>
      ) : (
        <Loading />
      )}
    </Dialog>
  );
}
