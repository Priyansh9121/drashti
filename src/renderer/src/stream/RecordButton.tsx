import type { StreamResult } from '../../../shared/stream';
import { useNotice } from '../operator/actions';
import { Button, type ButtonSize } from '../ui/Button';
import { CircleDot, FolderOpen, Mic, Square, Video } from '../ui/icons';
import { MenuButton, type MenuEntry } from '../ui/Menu';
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

/** The same Record control in Pro and Simple Mode. */
export function RecordButton({
  size = 'md',
  allowFolderChoice = false,
}: {
  size?: ButtonSize;
  allowFolderChoice?: boolean;
}) {
  const status = useStream((s) => s.status);
  const rec = status?.recording;
  if (!rec) return null;
  if (rec.state !== 'off')
    return (
      <Button
        size={size}
        icon={Square}
        data-testid="stop-recording"
        onClick={() =>
          recordAction(
            () => window.drashti.stream.stopRecording(),
            rec.kind === 'sound' ? STREAM_FAILED.stopSound : STREAM_FAILED.stopVideo,
          )
        }
      >
        {rec.kind === 'sound' ? 'Stop sound recording' : 'Stop video recording'}
      </Button>
    );
  if (!rec.folder && !allowFolderChoice)
    return (
      <Button
        size={size}
        icon={CircleDot}
        data-testid="start-recording"
        onClick={() =>
          useNotice.setState({ text: 'An admin needs to choose a recording folder in Pro Mode.' })
        }
      >
        Record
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
      testId="start-recording"
      entries={entries}
    >
      Record
    </MenuButton>
  );
}
