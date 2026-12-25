import { useState } from 'react';
import { Words31 } from '../ui/movement/Answers31';
import type { StreamStatus } from '../../../shared/stream/stream';
import { placeName, STREAM_PRESETS } from '../../../shared/stream/stream';
import { Button } from '../ui/buttons/Button';
import { ConsoleIcon30 } from '../ui/buttons/ConsoleButtonPaint';
import { cx } from '../ui/drawing/cx';
import { useDeviceNow } from '../ui/device-now';
import { ConfirmDialog } from '../ui/dialogs/Dialog';
import { Faces } from '../ui/drawing/Faces';
import { HardDrive, Radio, Square, Wifi, WifiOff } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { SectionTitle } from '../ui/panels/Panel';
import { Waiting } from '../ui/numbers/Waiting';
import { RecordButton } from './RecordButton';
import { useWorkHold30, useWorkProps30 } from '../operator/start/operator-work';
import { beginGoLiveWork30, settleGoLiveRequest30, streamAction, useStream } from './stream-store';
import { STREAM_FAILED } from './stream-failed-words';
import { YouTubeEndLine, YouTubeGoLiveLine, YouTubeOnAir } from './YouTubeOnAir';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/*
 * Going live and recording. Go Live and End always ask first: a stream is
 * public. No key starts or ends one. Recording can go with the stream or
 * without it, and a dropped connection never stops it.
 */

/** 1:02:03, or 2:03 under an hour. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

function gigabytes(bytes: number | null): string {
  return bytes === null ? '—' : `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function Figure({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="rounded-md border border-line bg-panel-2 px-2.5 py-1.5">
      <div className="text-2xs font-bold tracking-wide text-muted uppercase">{label}</div>
      <div className="text-sm text-fg tabular-nums" data-testid={testId}>
        {value}
      </div>
    </div>
  );
}

const healthWords: Record<StreamStatus['live']['health'], string> = {
  good: 'Good',
  struggling: 'Struggling',
  reconnecting: 'Reconnecting',
  off: '—',
};

function GoLiveConfirm({ status, onDone }: { status: StreamStatus; onDone: () => void }) {
  const profile = useStream((s) => s.profiles?.profiles.find((p) => p.id === s.profiles?.activeId));
  const preset = profile ? STREAM_PRESETS[profile.preset] : null;
  // Every place it goes (Session 28), by name (a name twice: how many places).
  const names = profile ? [profile.url, ...profile.more.map((d) => d.url)].map(placeName) : ['YouTube'];
  const unique = [...new Set(names)];
  const where =
    (unique.length > 1
      ? `${unique.slice(0, -1).join(', ')} and ${unique.at(-1) ?? ''}`
      : (unique[0] ?? 'YouTube')) + (unique.length < names.length ? ` (${String(names.length)} places)` : '');
  return (
    <ConfirmDialog
      title={`Go live on ${where}?`}
      confirmLabel="Go live"
      confirmVariant="primary"
      testId="go-live-confirm"
      onCancel={onDone}
      onConfirm={() => {
        onDone();
        const workId = beginGoLiveWork30();
        void streamAction(() => window.drashti.stream.goLive({ confirmed: true }), STREAM_FAILED.goLive).then(
          (result) => settleGoLiveRequest30(workId, result),
        );
      }}
    >
      <p>Everyone with the stream’s link will see and hear it, from now until you end it.</p>
      <YouTubeGoLiveLine />
      <p className="text-muted">
        {profile?.name ?? 'Profile'}
        {preset ? ` · ${preset.label} (${preset.height}p)` : ''} · showing{' '}
        {status.layout === 'camera' ? 'the camera and words' : 'the slides'}
      </p>
    </ConfirmDialog>
  );
}

function EndConfirm({ onDone }: { onDone: () => void }) {
  return (
    <ConfirmDialog
      title="End the stream?"
      confirmLabel="End the stream"
      testId="end-confirm"
      onCancel={onDone}
      onConfirm={() => {
        onDone();
        void streamAction(() => window.drashti.stream.end({ confirmed: true }), STREAM_FAILED.end);
      }}
    >
      <p>The stream stops for everyone watching. Recording, if it is on, carries on.</p>
      <YouTubeEndLine />
    </ConfirmDialog>
  );
}

export function OnAirControls({ status }: { status: StreamStatus }) {
  const [asking, setAsking] = useState<'live' | 'end' | null>(null);
  const work = useWorkProps30('stream-go-live');
  const holdOrigin = useWorkHold30('stream-go-live');
  const now = useDeviceNow();
  const profile = useStream((s) => s.profiles?.profiles.find((p) => p.id === s.profiles?.activeId));
  const live = status.live;
  const on = live.state !== 'off';
  const noKey = profile !== undefined && !profile.hasKey;
  const healthTone =
    live.health === 'good' ? 'text-success-fg' : live.health === 'off' ? 'text-muted' : 'text-warning-fg';
  return (
    <section className="space-y-2" data-testid="stream-on-air">
      <SectionTitle>On air</SectionTitle>
      {status.resume && !on && (
        <Notice
          tone="warning"
          actions={
            <>
              {status.resume.live && (
                <Button size="sm" variant="primary" onClick={() => setAsking('live')}>
                  Go live again
                </Button>
              )}
              <Button size="sm" onClick={() => void window.drashti.stream.dismissResume()}>
                Dismiss
              </Button>
            </>
          }
        >
          Drashti stopped unexpectedly at {new Date(status.resume.stoppedAt).toLocaleTimeString()} while{' '}
          {status.resume.live ? 'on air' : 'recording'} with “{status.resume.profileName}”.
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {on && (
          <Button
            variant="danger"
            size="lg"
            icon={Square}
            data-testid="end-stream"
            // While End lets the places take their last seconds (endtail27), it cannot be pressed again.
            disabled={live.state === 'ending'}
            onClick={() => setAsking('end')}
          >
            End the stream…
          </Button>
        )}
        {(!on || holdOrigin) && (
          <Button
            {...work}
            variant="primary"
            size="lg"
            icon={Radio}
            data-testid="go-live"
            disabled={on || work.workState === 'busy' || noKey || !status.ffmpeg.available}
            onClick={() => setAsking('live')}
          >
            Go live…
          </Button>
        )}
        <span className="text-sm text-muted" data-testid="stream-live-state" aria-live="polite">
          {(live.state === 'starting' || live.state === 'reconnecting') && (
            <Waiting kind="joining" className="mr-1.5" />
          )}
          <Words31>
            {live.state === 'live'
              ? 'On air'
              : live.state === 'starting'
                ? 'Starting…'
                : live.state === 'reconnecting'
                  ? 'Reconnecting…'
                  : live.state === 'ending'
                    ? // End lets each place take what was encoded before it and send it (endtail27; the owner's ruling
                      // of 10 Dec 2026): up to 30 s, or until Stop waiting.
                      'Finishing the recording…'
                    : 'Not on air'}
          </Words31>
        </span>
        {on && live.destinations.length > 1 && (
          <Faces
            what="On air"
            names={live.destinations.filter((d) => d.state === 'live').map((d) => capitalize(d.name))}
          />
        )}
        {live.state === 'ending' && (
          <Button
            size="sm"
            data-testid="stop-waiting"
            onClick={() =>
              void streamAction(() => window.drashti.stream.stopWaiting(), STREAM_FAILED.stopWaiting)
            }
          >
            Stop waiting
          </Button>
        )}
      </div>
      {live.state === 'ending' && (
        <p className="text-xs text-muted" data-testid="stream-ending-note">
          The stream’s last seconds are still going out, for up to 30 seconds. Stop waiting ends it now,
          without them.
        </p>
      )}
      {noKey && !on && (
        <p className="text-xs text-warning-fg">Paste the stream key in Stream settings to go live.</p>
      )}
      <YouTubeOnAir on={on} />
      {!status.ffmpeg.available && (
        <Notice tone="danger">
          Drashti’s copy of FFmpeg is missing, so it cannot stream or record. Install Drashti again.
        </Notice>
      )}
      {live.message && (
        <Notice tone={live.state === 'reconnecting' || live.health === 'struggling' ? 'warning' : 'info'}>
          <span data-testid="stream-live-message">{live.message}</span>
        </Notice>
      )}
      {on && live.destinations.length > 1 && (
        // Several places (Session 28): each one's own state and what it sends.
        <ul className="space-y-1 text-sm" data-testid="stream-places">
          {live.destinations.map((d) => (
            <li
              key={d.id}
              className="flex items-center gap-2"
              data-testid="stream-place"
              data-state={d.state}
            >
              <ConsoleIcon30
                icon={d.state === 'live' ? Wifi : WifiOff}
                size={14}
                className={d.state === 'live' ? 'text-success-fg' : 'text-warning-fg'}
              />
              <span className="font-medium">{capitalize(d.name)}</span>
              <span className="text-muted">
                {d.state === 'live'
                  ? `on air${d.bitrateKbps !== null ? `, ${(d.bitrateKbps / 1000).toFixed(1)} Mbps` : ''}`
                  : d.state === 'reconnecting'
                    ? 'reconnecting'
                    : 'starting'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {on && (
        <div className="grid grid-cols-3 gap-2">
          <Figure
            label="On air for"
            value={live.since ? clock(now - live.since) : '—'}
            testId="stream-on-air-for"
          />
          <div className="rounded-md border border-line bg-panel-2 px-2.5 py-1.5">
            <div className="text-2xs font-bold tracking-wide text-muted uppercase">Connection</div>
            <div className={cx('flex items-center gap-1 text-sm', healthTone)} data-testid="stream-health">
              <ConsoleIcon30 icon={live.health === 'good' ? Wifi : WifiOff} size={14} />
              {healthWords[live.health]}
            </div>
          </div>
          <Figure
            label="Sending"
            value={live.bitrateKbps !== null ? `${(live.bitrateKbps / 1000).toFixed(1)} Mbps` : '—'}
            testId="stream-bitrate"
          />
          <Figure
            label="Frames a second"
            value={live.fps !== null ? live.fps.toFixed(0) : '—'}
            testId="stream-fps"
          />
          <Figure label="Frames dropped" value={String(live.droppedFrames)} testId="stream-dropped" />
          <Figure label="Reconnections" value={String(live.reconnects)} testId="stream-reconnects" />
        </div>
      )}
      {status.encoder && <p className="text-xs text-muted">Encoder: {status.encoder}</p>}
      {asking === 'live' && <GoLiveConfirm status={status} onDone={() => setAsking(null)} />}
      {asking === 'end' && <EndConfirm onDone={() => setAsking(null)} />}
    </section>
  );
}

export function RecordingControls({ status }: { status: StreamStatus }) {
  const now = useDeviceNow();
  const rec = status.recording;
  const on = rec.state !== 'off';
  return (
    <section className="space-y-2" data-testid="stream-recording">
      <SectionTitle>Recording</SectionTitle>
      <div className="flex flex-wrap items-center gap-2">
        <RecordButton size="lg" allowFolderChoice />
      </div>
      <p className="truncate text-xs text-muted" title={rec.folder ?? undefined}>
        {rec.folder ? `Recordings go in ${rec.folder}` : 'Choose where recordings go first.'}
      </p>
      {rec.state !== 'recording' && (
        // Asked for, and not begun until REC shows: what is said or sung meanwhile is not in it.
        <p className="text-xs text-muted" aria-live="polite" data-testid="recording-words">
          {on
            ? 'Getting the recording ready…'
            : 'Video records the stream’s layout and uses about 3 GB an hour.'}
        </p>
      )}
      {rec.message && <Notice tone="warning">{rec.message}</Notice>}
      {rec.warning && (
        <Notice tone="warning" data-testid="recording-warning">
          {rec.warning}
        </Notice>
      )}
      {on && (
        <div className="grid grid-cols-3 gap-2">
          <Figure
            label="Recording for"
            value={rec.since ? clock(now - rec.since) : '—'}
            testId="recording-for"
          />
          <div className="rounded-md border border-line bg-panel-2 px-2.5 py-1.5">
            <div className="text-2xs font-bold tracking-wide text-muted uppercase">Drive free</div>
            <div
              className="flex items-center gap-1 text-sm text-fg tabular-nums"
              data-testid="recording-free"
            >
              <HardDrive size={14} aria-hidden="true" className="text-muted" />
              {gigabytes(rec.freeBytes)}
            </div>
          </div>
          <Figure
            label="Time left"
            value={
              rec.secondsLeft === null
                ? '—'
                : rec.secondsLeft > 99 * 3600
                  ? 'Many hours'
                  : clock(rec.secondsLeft * 1000)
            }
            testId="recording-left"
          />
        </div>
      )}
      {on && rec.file && <p className="truncate text-xs text-faint">File: {rec.file}</p>}
    </section>
  );
}
