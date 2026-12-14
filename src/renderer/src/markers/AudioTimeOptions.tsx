import { useState } from 'react';
import type { EngineCommand } from '../../../shared/engine/commands';
import { useEngine } from '../engine/engine-store';
import { useMedia } from '../library/library-store';
import { openMediaInfo } from '../library/media-info';
import { dispatch } from '../operator/actions';
import { useMode } from '../operator/mode-store';
import { usePractice } from '../practice/practice-store';
import { useNow } from '../render/useNow';
import { Badge } from '../ui/Badge';
import { Info, MoreHorizontal, Repeat } from '../ui/icons';
import { MenuButton, type MenuEntry } from '../ui/Menu';
import { barNow, playingRows, type PlayingRow } from './playing-rows';

export interface AudioTimeOptionFacts {
  atMs: number;
  known: boolean;
  markA: number | null;
  repeating: boolean;
  mediaId: string;
  name: string;
  setMarkA: (value: number | null) => void;
  send: (command: EngineCommand) => unknown;
  openInfo: (media: { id: string; name: string }) => void;
}
/** Original audio-row actions, with original command forms and disabled-state rules. */
export function audioTimeEntries(facts: AudioTimeOptionFacts): readonly MenuEntry[] {
  return [
    {
      label: 'Repeat from here (A)',
      icon: Repeat,
      disabled: !facts.known,
      onSelect: () => facts.setMarkA(Math.round(facts.atMs)),
    },
    {
      label: '…to here (B)',
      disabled: facts.markA === null || !facts.known,
      onSelect: () => {
        if (facts.markA === null) return;
        void facts.send({
          type: 'repeatAb',
          playing: { layer: 'audio' },
          fromMs: facts.markA,
          toMs: Math.round(facts.atMs),
        });
        facts.setMarkA(null);
      },
    },
    ...(facts.repeating
      ? [
          {
            label: 'Stop repeating A-B',
            onSelect: () => {
              void facts.send({ type: 'stopAb', playing: { layer: 'audio' } });
            },
          },
        ]
      : []),
    {
      label: 'Media information…',
      icon: Info,
      separatorBefore: true,
      onSelect: () => facts.openInfo({ id: facts.mediaId, name: facts.name }),
    },
  ];
}
/** Only the More/AB part moves; play/pause/seek belong to the fixed Sound desk. */
function AudioOptionsForRow({ row, repeating }: { row: PlayingRow; repeating: boolean }) {
  const now = useNow(250);
  const [markA, setMarkA] = useState<number | null>(null);
  const name = useMedia((s) => s.media.find((media) => media.id === row.playing.mediaId)?.name ?? row.short);
  const bar = barNow(row.playing, now);
  const entries = audioTimeEntries({
    atMs: bar.atMs,
    known: bar.durationMs !== null,
    markA,
    repeating,
    mediaId: row.playing.mediaId,
    name,
    setMarkA,
    send: dispatch,
    openInfo: openMediaInfo,
  });
  return (
    <div className="flex items-center gap-2" data-testid="audio-time-options">
      <MenuButton
        label={`More for ${row.short}`}
        icon={MoreHorizontal}
        entries={entries}
        testId="time-bar-more"
      />
      {markA !== null && (
        <span data-testid="audio-repeat-a" className="text-xs">
          A: {Math.round(markA / 1000)}s · Choose B
        </span>
      )}
      {repeating && <Badge data-testid="time-bar-ab">A-B</Badge>}
    </div>
  );
}
/** Supplied to AudioGroup.secondary before the arranged audio-layer bar is excluded. */
export function AudioTimeOptions() {
  const state = useEngine((s) => s.state);
  const practising = usePractice((s) => s.on);
  const pro = useMode((s) => s.mode === 'pro');
  const row = playingRows(state).find((item) => item.playing.ref.layer === 'audio');
  return !practising && pro && row ? (
    <AudioOptionsForRow key={row.key} row={row} repeating={state?.layers.audio?.ab !== undefined} />
  ) : null;
}
