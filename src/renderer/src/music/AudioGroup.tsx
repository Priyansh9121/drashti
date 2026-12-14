import { type ReactNode, useEffect } from 'react';
import { AudioTimeOptions } from '../markers/AudioTimeOptions';
import { AudioToolLevels } from '../sound/SoundLevels';
import { MusicStepsAside } from '../sound/MusicStepsAside';
import { LIVE_SECTION, PanelGroup } from '../ui/Panel';
import { Music } from '../ui/icons';
import { AudioAddMenu, MusicPanel } from './MusicPanel';
import { connectMusic } from './music-store';

/*
 * Audio in the live column (Session 26a's group: the audio playlists, Session 55's Part 13; Music steps aside, Part
 * 7), one part for both modes: Pro Mode's under LIVE, and Simple Mode's in the same place since Session 56 (the owner:
 * "The Audio panel on the right, under LIVE and above Black-out… build nothing new for it, just make it reachable").
 * Its changes go through Simple Mode's guards on Main (main/simple-mode.ts), within their bounds. Pro Mode's is the
 * first of the sections under LIVE (alpha.22), folded at each start as they all are; Simple Mode's opens as before.
 */
export function AudioGroup({
  platform,
  section = false,
  presentation = 'legacy',
  secondary = presentation === 'desk' ? <AudioTimeOptions /> : undefined,
}: {
  platform: string;
  section?: boolean;
  presentation?: 'legacy' | 'desk';
  /** Existing audio extras; desk defaults to the canonical More/AB actions before its old row moves. */
  secondary?: ReactNode;
}) {
  // The lists are known while the heading shows, folded or not: its + names a new list past them and imports into the
  // list shown (alpha.22's review: folded at the start, the + acted on no lists at all).
  useEffect(() => {
    connectMusic();
  }, []);
  return (
    <PanelGroup
      title="Audio"
      icon={Music}
      remember="audio"
      defaultOpen={!section}
      keep={section ? LIVE_SECTION.keep : 'computer'}
      help="audio"
      actions={<AudioAddMenu />}
      data-testid="audio-group"
    >
      <MusicPanel platform={platform} presentation={presentation} />
      {presentation === 'desk' && <AudioToolLevels />}
      {secondary}
      {/* Music steps aside under a video with sound (Session 55, Part 7). */}
      <MusicStepsAside />
    </PanelGroup>
  );
}
