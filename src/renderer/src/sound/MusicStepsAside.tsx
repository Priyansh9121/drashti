import { EVEN_LOUDNESS_LUFS } from '../../../shared/sound';
import { Toggle } from '../ui/Toggle';
import { setStepsAside, useSound } from './sound-store';

/*
 * Audio's Music steps aside switch (Session 55, Part 7, K; shared/sound.ts): on (the default), the music (a sound, or
 * an audio playlist's track) fades down over about a second under a video with sound, or a slide's or a deck's own
 * sound playing over it (the owner's answer of 30 Oct), never stopping, and back up when that ends or is cleared; off,
 * it plays on as loud as it was.
 */
export function MusicStepsAside() {
  const view = useSound((s) => s.view);
  return (
    <div className="space-y-1 px-3 py-2.5" data-testid="music-steps-aside">
      <Toggle
        checked={view?.stepsAside ?? true}
        disabled={view === null}
        onChange={(on) => void setStepsAside(on)}
        label="Music steps aside for a video"
        // A 24 px target (WCAG 2.5.8; targets, alpha.24: 20 px until then) in the 20 px line it had: it reaches 2 px
        // up into the padding and 2 px down into the 4 px gap under it (space-y-1), so the words under it stay put
        // (targets-24.spec.ts). Top-aligned in its line (alpha.28 UI): on the text's baseline it could land half a pixel
        // down when the panel above it moved (P4's tool grid), its words then 24.5 px down.
        className="-mt-0.5 mb-0.5 min-h-6 align-top"
        data-testid="music-steps-aside-switch"
      />
      <p className="text-xs text-muted">
        Under a video with sound, or a slide’s or a deck’s own sound, the music fades down, never stopping,
        and comes back as that ends.
      </p>
      {/* Even loudness (L), said where the sound is: the level chosen, and the way to play one file as it is. */}
      <p className="text-xs text-muted" data-testid="even-loudness-note">
        Every video and sound plays at an even loudness (−{Math.abs(EVEN_LOUDNESS_LUFS)} LUFS, as streaming
        services play); right-click one to play it as it is.
      </p>
    </div>
  );
}
