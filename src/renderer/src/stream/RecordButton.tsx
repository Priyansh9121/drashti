import type { StreamResult } from '../../../shared/stream/stream';
import { useNotice } from '../operator/actions';
import { Button, type ButtonSize } from '../ui/buttons/Button';
import { CircleDot, FolderOpen, Mic, Square, Video } from '../ui/drawing/icons';
import { MenuButton, type MenuEntry } from '../ui/dialogs/Menu';
import { streamAction, useStream } from './stream-store';
import { STREAM_FAILED } from './stream-failed-words';

function recordAction(run: () => Promise<StreamResult>, failed: string): void {
  void streamAction(run, failed).then((result) => {
    if (!result.ok) useNotice.setState({ text: result.message });
  });
}

export function RecordingFolder() {
  const rec = useStream((s) => s.status?.recording);
  return (
    <Button
      icon={FolderOpen}
      disabled={rec?.state !== 'off'}
      data-testid="recording-folder"
      onClick={() =>
        recordAction(
          () => window.drashti.stream.pickFolder(),
          rec?.folder ? STREAM_FAILED.changeFolder : STREAM_FAILED.chooseFolder,
        )
      }
    >
      {rec?.folder ? 'Change recording folder…' : 'Choose recording folder…'}
    </Button>
  );
}

/**
 * Below 700 px tall a compact Record is its icon alone (alpha.28, ui29 P4e, the owner's "Compact LIVE block": Simple
 * Mode's LIVE block), its words said and in its tooltip, as the levels' mutes are (sound/SoundLevels.tsx).
 */
const COMPACT_BUTTON = '[@media(max-height:699px)]:w-8 [@media(max-height:699px)]:px-0';
const COMPACT_WORDS = '[@media(max-height:699px)]:sr-only';

/** The same Record control in Pro and Simple Mode. */
export function RecordButton({
  size = 'md',
  allowFolderChoice = false,
  compact = false,
}: {
  size?: ButtonSize;
  allowFolderChoice?: boolean;
  /** Its icon alone below 700 px tall (Simple Mode's LIVE block). */
  compact?: boolean;
}) {
  const status = useStream((s) => s.status);
  const rec = status?.recording;
  if (!rec) return null;
  if (rec.state !== 'off')
    return (
      <Button
        size={size}
        icon={Square}
        className={compact ? COMPACT_BUTTON : undefined}
        title={compact ? stopWords(rec.kind) : undefined}
        data-testid="stop-recording"
        onClick={() =>
          recordAction(
            () => window.drashti.stream.stopRecording(),
            rec.kind === 'sound' ? STREAM_FAILED.stopSound : STREAM_FAILED.stopVideo,
          )
        }
      >
        <Words compact={compact}>
          {rec.kind === 'sound' ? 'Stop sound recording' : 'Stop video recording'}
        </Words>
      </Button>
    );
  if (!rec.folder && !allowFolderChoice)
    return (
      <Button
        size={size}
        icon={CircleDot}
        className={compact ? COMPACT_BUTTON : undefined}
        title={compact ? 'Record' : undefined}
        data-testid="start-recording"
        onClick={() =>
          useNotice.setState({ text: 'An admin needs to choose a recording folder in Pro Mode.' })
        }
      >
        <Words compact={compact}>Record</Words>
      </Button>
    );
  const entries: MenuEntry[] = [
    {
      label: 'Record sound',
      icon: Mic,
      disabled: !rec.folder,
      onSelect: () =>
        recordAction(() => window.drashti.stream.startSoundRecording(), STREAM_FAILED.recordSound),
    },
    {
      label: 'Record video',
      // Its own icon, as Record sound and the folder's have theirs (alpha.27, ui-top11's A pass: the one without).
      icon: Video,
      disabled: !rec.folder || !status.ffmpeg.available,
      onSelect: () => recordAction(() => window.drashti.stream.startRecording(), STREAM_FAILED.recordVideo),
    },
  ];
  if (allowFolderChoice)
    entries.push({
      label: rec.folder ? 'Change recording folder…' : 'Choose recording folder…',
      icon: FolderOpen,
      separatorBefore: true,
      onSelect: () =>
        recordAction(
          () => window.drashti.stream.pickFolder(),
          rec.folder ? STREAM_FAILED.changeFolder : STREAM_FAILED.chooseFolder,
        ),
    });
  return (
    <MenuButton
      label="Record"
      size={size}
      variant="secondary"
      icon={CircleDot}
      className={compact ? COMPACT_BUTTON : ''}
      title={compact ? 'Record' : undefined}
      testId="start-recording"
      entries={entries}
    >
      <Words compact={compact}>Record</Words>
    </MenuButton>
  );
}

function stopWords(kind: 'sound' | 'video'): string {
  return kind === 'sound' ? 'Stop sound recording' : 'Stop video recording';
}

/** A compact button's words: said, and shown from 700 px tall. */
function Words({ compact, children }: { compact: boolean; children: string }) {
  return compact ? <span className={COMPACT_WORDS}>{children}</span> : <>{children}</>;
}
