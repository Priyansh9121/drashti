# a25: hall speakers / TV go silent mid-video on a Mac, then come back (QA25-AUDIODROP-1/2) — code reading only, 29 Nov 2026

Read-only agent (no runs). The hall picture is MUTED; hall sound comes from the hidden "Drashti audio" window
(src/main/windows/audio-window.ts, src/renderer/src/audio/main.ts): <audio> -> MediaElementSource -> level gain ->
videoLevel gain -> master gain -> AudioContext (setSinkId chosen or '' = system default, audio/main.ts:70-101).

Ranked candidates
1. Sink/device churn (MOST LIKELY): audio/main.ts:445 devicechange -> findOutputs (:372-396); a failed probe
   (new Audio().setSinkId) sets state 'missing' and playOn('') moves to the default, then back when the chosen device
   reappears (:384-392); each setSinkId rebuilds the output stream (~0.1-3 s silence). macOS HDMI/TV renegotiation
   (TV sleep, EDID/hotplug, sample-rate change) fires devicechange. statechange -> resume() (:72-90) cannot catch a
   context stuck 'running' on a stopped device.
2. Drift resync seeks: render/playback.ts:384-440, :247-251 (check every 250 ms; jump over 0.5 s: shared/media.ts:381,
   :389-397; up to 3 re-aims); a slow audio window or a VFR yt-dlp file can drift > 0.5 s -> seeks -> short gaps.
3. Gain flaps: audio/main.ts setLevel/applyLevels (:121-150), StepAside, video-envelope.ts, CuedStartKeeper /
   retainCueSounds / :271 release timer.
Also possible: the watchdog reloading a busy audio window (index.ts:10703); Chromium's SilentSinkSuspender after 30 s
of zeros (the audio window's meter graph has no -150 dB keeper, unlike cue-clock.ts).

Tests: none plays a long video and listens for gaps (sound.spec.ts:103, :313; sound-levels.spec.ts:163;
sound-everything.spec.ts). A gap test: a 5+ minute generated tone video; sample the audio page's body[data-level]
every ~50 ms and flag runs of -100 while playing; record data-gain, ctx.state, data-sinkId, currentTime/paused; fire a
fake devicechange, an enumerateDevices that briefly omits the chosen device, and a slowed audio page.
Not checked: audio-output.ts and the :380-395 fallback in detail.
