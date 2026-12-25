import type { EngineCommand } from '../../../../shared/engine/commands';
import type { EngineState } from '../../../../shared/engine/state';
import { playingOf } from '../../../../shared/engine/playing';
import { isRunning, type TimerState } from '../../../../shared/messages-and-timers/timers';
import { runningTimer } from './ToolWords';
import type { ToolId } from './tool-dock-state';

/** The one thing most often done to what a tool has up, as a small key in its row of the open panel. */
interface ToolDeed {
  readonly label: string;
  /** For a screen reader, whose reader hears the key without its row. */
  readonly says: string;
  readonly command: EngineCommand;
}

const counts = (timer: TimerState) => timer.kind === 'countdown' || timer.kind === 'countup';

function timerDeed(timers: readonly TimerState[], now: number): ToolDeed | null {
  const runs = runningTimer(timers, now);
  // As its own keys in the tool (TimerKeys.tsx): one that goes to a time of day is stopped, not paused.
  if (runs)
    return counts(runs)
      ? { label: 'Pause', says: `Pause ${runs.name}`, command: { type: 'pauseTimer', timerId: runs.id } }
      : { label: 'Stop', says: `Stop ${runs.name}`, command: { type: 'resetTimer', timerId: runs.id } };
  // Which one to start is plain only where one was paused, or there is but one.
  const still = timers.filter((timer) => counts(timer) && !isRunning(timer));
  const paused = still.filter((timer) => timer.elapsedMs > 0);
  const one = paused.length === 1 ? paused[0] : still.length === 1 ? still[0] : undefined;
  return one
    ? { label: 'Start', says: `Start ${one.name}`, command: { type: 'startTimer', timerId: one.id } }
    : null;
}

/** What a tool's small key does now; none where nothing of it is up and nothing is ready to start. */
export function toolDeed(id: ToolId, state: EngineState | null, now: number): ToolDeed | null {
  if (!state) return null;
  const { layers } = state;
  switch (id) {
    case 'audio':
      if (!layers.audio) return null;
      if (!layers.audio.music)
        return { label: 'Clear', says: 'Clear the audio', command: { type: 'clearLayer', layer: 'audio' } };
      return playingOf(state, { layer: 'audio' })?.paused
        ? { label: 'Play', says: 'Play the music', command: { type: 'resumeMusic' } }
        : { label: 'Pause', says: 'Pause the music', command: { type: 'pauseMusic' } };
    case 'stage':
      return state.stageMessage === null
        ? null
        : { label: 'Hide', says: 'Hide the stage message', command: { type: 'clearStageMessage' } };
    case 'messages':
      return layers.messages.length === 0
        ? null
        : { label: 'Clear', says: 'Clear messages', command: { type: 'clearLayer', layer: 'messages' } };
    case 'timers':
      return timerDeed(state.timers, now);
    case 'lower-thirds':
      return layers.lowerThird
        ? { label: 'Hide', says: 'Hide the lower third', command: { type: 'hideLowerThird' } }
        : null;
    case 'video-inputs':
      return layers.background?.kind === 'input'
        ? {
            label: 'Clear',
            says: 'Clear the video input',
            command: { type: 'clearLayer', layer: 'background' },
          }
        : null;
    default:
      return null;
  }
}
