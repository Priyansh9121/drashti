import { useEffect, useState } from 'react';
import { Words31 } from '../ui/movement/Answers31';
import { formatBytes } from '../../../shared/words/format';
import type { LinkQuality, LinkView, YouTubeType } from '../../../shared/library/links';
import {
  aboveTheUsual,
  checkLink,
  heightLabel,
  linkKind,
  linkQualities,
  qualityWords,
} from '../../../shared/library/links';
import { Button } from '../ui/buttons/Button';
import { ComingIn } from '../ui/numbers/ComingIn';
import { Dialog } from '../ui/dialogs/Dialog';
import { Field, Select, TextInput } from '../ui/panels/Field';
import { Waiting } from '../ui/numbers/Waiting';
import { Checkbox } from '../ui/buttons/Toggle';
import { FolderOpen } from '../ui/drawing/icons';
import { fileName } from '../playlists/add/drop-names';
import { closeLinkDialog, connectLinks, importLink, lookLink, stopDownload, useLinks } from './link-store';

/** Metadata is checked on paste; only Download starts a download. */
function LinkWindow({ audio }: { audio: boolean }) {
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [edited, setEdited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [captionChoice, setCaptionChoice] = useState<boolean | null>(null);
  const [qualityPick, setQualityPick] = useState<number | null>(null);
  const [formatPick, setFormatPick] = useState<YouTubeType>('mp4');
  const format = audio ? 'mp3' : formatPick;
  const sound = format === 'mp3';
  const view = useLinks((state) => state.view);
  const problem = useLinks((state) => state.problem);
  const kind = linkKind(text);
  const check = kind ? checkLink(kind, text) : null;
  const current = check?.ok && view?.link === check.url;
  const validation = !text.trim()
    ? null
    : kind === null
      ? 'Paste a share link from YouTube or Dropbox.'
      : check && !check.ok
        ? check.message
        : null;
  const extension =
    kind === 'youtube'
      ? sound
        ? '.mp3'
        : '.mp4'
      : current && view.look?.shape === 'file'
        ? (/\.[^.]+$/u.exec(view.look.name)?.[0] ?? '')
        : '';
  const downloadCaptions = captionChoice ?? view?.downloadCaptions ?? true;
  const captionCount =
    current && view.look?.video
      ? new Set((view.look.video.captions ?? []).map((track) => track.language)).size
      : null;
  // Quality (alpha.24): once a YouTube link is checked, what it offers; none for Dropbox (one quality) or no heights.
  const qualities = current && view.look?.video ? linkQualities(view.look.video, sound) : null;
  const quality = qualities?.options.some((option) => option.value === qualityPick)
    ? qualityPick
    : (qualities?.initial ?? null);
  // Above the 1080p it begins with, by the short side of the picture (hunt S3-2: an upright 1080 × 1920 is not).
  const above =
    current && view.look?.video && quality !== null ? aboveTheUsual(view.look.video, quality) : false;
  useEffect(() => {
    if (!text.trim() || submitting) return;
    const timer = setTimeout(() => {
      void lookLink(text);
    }, 250);
    return () => clearTimeout(timer);
  }, [text, submitting]);
  const displayedName = edited ? name : current ? (view.suggestedName ?? '') : '';

  function changeLink(value: string) {
    setText(value);
    setName('');
    setEdited(false);
    setQualityPick(null);
    useLinks.setState({ problem: null });
  }

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    const options = {
      name: displayedName,
      captions: downloadCaptions,
      ...(quality === null || !qualities?.options.length ? {} : { quality }),
    };
    if (await importLink(text, options, format)) closeLinkDialog();
    else setSubmitting(false);
  }
  return (
    <Dialog
      title={audio ? 'Import YouTube sound (MP3)' : 'Import from a Link'}
      size="md"
      testId="link-paste"
      onClose={submitting ? null : closeLinkDialog}
      note={text.trim() === '' && 'Paste a link first.'}
      footer={
        <>
          <Button disabled={submitting} onClick={closeLinkDialog}>
            Cancel
          </Button>
          <Button
            variant="primary"
            data-console-magnetic=""
            type="submit"
            form="link-download-form"
            data-testid="link-download"
            busy={submitting}
            disabled={!check?.ok}
          >
            Download
          </Button>
        </>
      }
    >
      <form
        id="link-download-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label="YouTube or Dropbox link" error={validation}>
          <TextInput
            data-autofocus
            data-testid="link-text"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            value={text}
            onChange={(event) => changeLink(event.target.value)}
            onPaste={(event) => {
              event.preventDefault();
              changeLink(event.clipboardData.getData('text/plain'));
            }}
          />
        </Field>
        {kind === 'youtube' && !audio && (
          <Field label="Format">
            <Select
              data-testid="link-format"
              value={format}
              onChange={(event) => {
                setFormatPick(event.target.value === 'mp3' ? 'mp3' : 'mp4');
                setQualityPick(null);
              }}
            >
              <option value="mp4">MP4 video</option>
              <option value="mp3">MP3 audio</option>
            </Select>
          </Field>
        )}
        <Field
          label="Name"
          hint={
            current && view.waitingFor
              ? 'The title comes when the stream stops. You may type a name now.'
              : 'You can change the name. Drashti keeps the file type.'
          }
        >
          <div className="flex items-center gap-2">
            <TextInput
              data-testid="link-name"
              className="flex-1"
              value={displayedName}
              placeholder="The title appears after checking the link"
              onChange={(event) => {
                setEdited(true);
                setName(event.target.value);
              }}
            />
            {extension && <span className="text-sm text-muted">{extension}</span>}
          </div>
        </Field>
        <Field label="Save in">
          <div className="flex min-w-0 items-center gap-2">
            <TextInput data-testid="link-folder" className="flex-1" readOnly value={view?.folder ?? ''} />
            <Button data-testid="link-choose-folder" onClick={() => void window.drashti.links.pickFolder()}>
              Choose…
            </Button>
          </div>
        </Field>
        {qualities && qualities.options.length > 0 && quality !== null && (
          <Field
            label="Quality"
            hint={
              sound
                ? 'Best sounds best; a lower number makes a smaller file.'
                : above
                  ? 'Above 1080p: a bigger file, harder to play smoothly, for little the hall can see.'
                  : 'To begin with, the best up to 1080p.'
            }
          >
            <Select
              data-testid="link-quality"
              value={String(quality)}
              onChange={(event) => setQualityPick(Number(event.target.value))}
            >
              {qualities.options.map((option) => (
                <option key={option.value} value={String(option.value)}>
                  {qualityLabel(option)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {kind === 'youtube' && (
          <div className="space-y-2">
            <Checkbox
              data-testid="link-captions"
              label="Download its captions"
              checked={downloadCaptions}
              onChange={(event) => setCaptionChoice(event.target.checked)}
            />
            {captionCount !== null && (
              <p data-testid="link-caption-count" role="status" className="text-xs text-muted">
                {captionCount
                  ? `Captions: ${String(captionCount)} ${captionCount === 1 ? 'language' : 'languages'}`
                  : 'Captions: none available'}
              </p>
            )}
            {downloadCaptions && (
              <Field
                label="Captions for learning"
                hint="A second copy, with the video’s details, in a folder for each video."
              >
                <div className="flex min-w-0 items-center gap-2">
                  <TextInput
                    data-testid="link-captions-folder"
                    className="flex-1"
                    readOnly
                    value={view?.captionsFolder ?? ''}
                  />
                  <Button
                    data-testid="link-choose-captions-folder"
                    onClick={() => void window.drashti.links.pickFolder('captions')}
                  >
                    Choose…
                  </Button>
                </div>
              </Field>
            )}
          </div>
        )}
        {problem && (
          <p role="alert" data-testid="link-problem" className="text-sm text-danger-fg">
            {problem}
          </p>
        )}
        {current && !problem && (
          <p role="status" className="text-xs text-muted">
            {!view.waitingFor && view.phase === 'looking' && (
              <Waiting kind="joining" size={14} className="mr-1.5" />
            )}
            {view.waitingFor
              ? 'The link is checked after the stream or the recording. Press Download now and it waits its turn.'
              : view.phase === 'looking'
                ? 'Checking link…'
                : (view.message ?? 'Ready to download.')}
          </p>
        )}
      </form>
    </Dialog>
  );
}

/** A Quality choice in words, with about how big its file is when that is known: "720p, about 25.3 MB". */
const qualityLabel = (option: LinkQuality): string =>
  option.bytes === null ? option.label : `${option.label}, about ${formatBytes(option.bytes)}`;

export function LinkDialog() {
  const open = useLinks((state) => state.open);
  const audio = useLinks((state) => state.audio !== null);
  useEffect(connectLinks, []);
  return open ? <LinkWindow audio={audio} /> : null;
}

/** How much of the download is here, once its size is known. */
const shareOf = ({ progress }: LinkView): number | null =>
  progress?.total ? progress.done / progress.total : null;

function linkProgress(view: LinkView): string | null {
  switch (view.phase) {
    case 'looking':
      if (view.waitingFor) return 'Link check waits while the stream is in use';
      return view.look ? 'Checking where to save the download…' : 'Checking link…';
    case 'waiting':
      return 'Download waits while the stream is in use';
    case 'downloading': {
      const share = shareOf(view);
      const percent = share === null ? '' : ` ${String(Math.round(100 * share))}%`;
      // A YouTube download says its quality too (alpha.24): "Downloading from YouTube 42%, 720p".
      // An upright video's as its Quality names it (hunt S3-2: 1080 × 1920 is 1080p).
      const quality =
        view.kind === 'youtube' && view.choice ? `, ${qualityWords(view.choice, view.look?.video)}` : '';
      return `Downloading from ${view.kind === 'youtube' ? 'YouTube' : 'Dropbox'}${percent}${quality}`;
    }
    case 'unpacking':
      return 'Unpacking download…';
    case 'converting':
      return view.waitingFor ?? `Making video ${heightLabel(view.maxHeight)}…`;
    case 'importing':
      return view.waitingFor ? `Saving download waits while ${view.waitingFor}` : 'Importing download…';
    default:
      return null;
  }
}

export function LinkStatus({ platform }: { platform: string }) {
  const view = useLinks((state) => state.view);
  if (!view) return null;
  const text = linkProgress(view);
  const showSaved = view.saved !== null && (view.phase === 'done' || view.phase === 'failed');
  if (!text && !showSaved) return null;
  const [first, ...more] = text ? [] : (view.saved?.files ?? []);
  const saved =
    first !== undefined &&
    `Saved ${more.length > 0 ? `${String(more.length + 1)} files` : `“${fileName(first)}”`}.`;
  const canStop = ['looking', 'waiting', 'downloading', 'unpacking'].includes(view.phase);
  const savedLabel = platform === 'darwin' ? 'Show in Finder' : 'Show in Explorer';
  return (
    <div data-testid="link-status" data-phase={view.phase} className="flex min-w-0 items-center gap-1.5">
      {text && (
        <span role="status" title={text} className="flex min-w-0 items-center gap-1.5 text-accent">
          <ComingIn share={view.phase === 'downloading' ? shareOf(view) : null} size={16} />
          <span className="truncate">
            <Words31>{text}</Words31>
          </span>
        </span>
      )}
      {/* In the arrow's place: the ring is the tick's, once the file is here, with the file's name after it. */}
      {saved && (
        <span role="status" title={saved} className="flex min-w-0 items-center gap-1.5">
          {view.phase === 'done' && (
            <span className="text-accent">
              <ComingIn done size={16} />
            </span>
          )}
          <span className="truncate">{saved}</span>
        </span>
      )}
      {canStop && (
        <Button size="sm" className="h-5" data-testid="link-stop" onClick={() => void stopDownload()}>
          Stop
        </Button>
      )}
      {showSaved && (
        <Button
          size="sm"
          icon={FolderOpen}
          className="h-5 whitespace-nowrap"
          data-testid="link-show-saved"
          onClick={() => void window.drashti.links.showSaved(null)}
        >
          {savedLabel}
        </Button>
      )}
    </div>
  );
}
