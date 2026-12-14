import { useEffect, useRef, useState } from 'react';
import { playingOf } from '../../../shared/engine/playing';
import { cleanLevel } from '../../../shared/sound';
import { getCurrentEngineState, useEngine } from '../engine/engine-store';
import { connectMusic, useMusic } from '../music/music-store';
import { dispatch, useNotice } from '../operator/actions';
import { engineNow } from '../render/clock';
import { useNow } from '../render/useNow';
import { SoundDesk } from './SoundDesk';
import { SoundDeskActions } from './sound-desk-actions';
import { soundDeskModel } from './sound-desk';
import { latestSender } from './latest-sender';
import { SoundStatus } from './SoundLevels';

export interface SoundDeskConnectedProps {
  onOpenAudio: () => void;
  /** Null retains the checkpoint's read-only output status in a mode without the chooser. */
  onOpenSound: (() => void) | null;
}

/** Existing store/command adapter. Its parent supplies the canonical Audio-tool opener. */
export function SoundDeskConnected({ onOpenAudio, onOpenSound }: SoundDeskConnectedProps) {
  const state = useEngine((s) => s.state);
  const unread = useEngine((s) => s.unread);
  const view = useMusic((s) => s.view);
  const now = useNow(250);
  const [fading, setFading] = useState(false);
  const [moving, setMoving] = useState<number | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [actions] = useState(
    () =>
      new SoundDeskActions({
        current: () => {
          const engine = getCurrentEngineState();
          const model = soundDeskModel(engine, useMusic.getState().view, engineNow());
          return {
            key: model.track?.key ?? null,
            volume: model.volume,
            muted: model.muted,
            paused: model.track?.paused ?? false,
            disabled: useEngine.getState().unread || !engine || Boolean(engine.stopped),
          };
        },
        writeLevel: async (level) => {
          const result = await window.drashti.sound.setLevel('audio', level);
          if (!result.ok) useNotice.setState({ text: result.message });
          return result.ok;
        },
        clearAudio: () => dispatch({ type: 'clearLayer', layer: 'audio' }),
        changed: setFading,
      }),
  );
  const [sendVolume] = useState(() => latestSender((level) => actions.volume(level)));
  useEffect(() => {
    actions.open();
    connectMusic();
    return () => {
      actions.dispose();
      if (settle.current) clearTimeout(settle.current);
    };
  }, [actions]);
  useEffect(() => {
    actions.changed();
  }, [actions, state, unread]);
  const model = soundDeskModel(state, view, now);
  const shown = moving ?? model.volume;
  return (
    <SoundDesk
      {...model}
      volume={shown}
      soundOutput={<SoundStatus onOpen={onOpenSound} />}
      meterLevel={model.meterLevel === null || model.meterLevel === 0 ? model.meterLevel : shown}
      fading={fading}
      disabled={!state || unread || Boolean(state.stopped)}
      onTogglePlayback={() => {
        actions.cancelFade();
        const engine = getCurrentEngineState();
        const playing = playingOf(engine, { layer: 'audio' });
        if (!playing) return;
        const current = soundDeskModel(engine, useMusic.getState().view, engineNow());
        void dispatch({
          type: playing.paused || current.track?.ended ? 'resumePlaying' : 'pausePlaying',
          playing: { layer: 'audio' },
        });
      }}
      onSeek={(toMs) => {
        actions.cancelFade();
        void dispatch({ type: 'moveTo', playing: { layer: 'audio' }, toMs });
      }}
      onVolumeChange={(level) => {
        actions.cancelFade();
        setMoving(cleanLevel(level));
        sendVolume(level);
        if (settle.current) clearTimeout(settle.current);
        settle.current = setTimeout(() => {
          settle.current = null;
          setMoving(null);
        }, 600);
      }}
      onFadeOut={() => {
        if (settle.current) clearTimeout(settle.current);
        settle.current = null;
        setMoving(null);
        actions.fadeOut();
      }}
      onStop={() => {
        actions.stop();
      }}
      onOpenAudio={onOpenAudio}
    />
  );
}
