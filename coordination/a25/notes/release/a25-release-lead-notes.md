# alpha.25 notes from the alpha.24 release lead (27-28 Nov 2026)

UI items are on N/reports/a25-ui-list.md (lead 2). These are the rest.

- studiofonts (s59-a22-studiofonts 6b51926a2, red + fix, Mac 15/0/0): the Lower Thirds studio's faces wait for ~3 s of quiet after a go-live. OPTIONAL: the 28 Nov probe ruled fonts out as source-preparation:101's cause (N/reports/a24-sourceprep-flake.md §5). Harmless on its own merits.
- caption-ai-real Gujarati: the model's cold first load (listening after 16.8 s; first phrase 3839 ms > 3000) on CI's Mac; warm the recogniser before the test (never raise the limit).
- The base race a25 item 47 (a loop put up before Go has landed on every picture page leaves the next cue never ready, BackgroundMedia.tsx:532-543).
- QA23-PCMLONG-2's audio-queue:126 long-frame flake on CI's Mac (owner: keep the 33 ms bound).
- Practice mode shows the show's pending cue with a Go that acts on the hall (a25 item 42, S2 BASE).
- Space on a focused button runs Next (a25 item 1; owner's call between A and B).
- The editor ResizeObserver flushSync; uitop/uihelp Help-on shifts (rooms).
- video-cue-crossfade:306 on CI's Mac (golive's line 124, run 46015446467): LIVE set its rate at +36 ms because the operator window's main thread was busy from Go-26 to +61, most likely rendering the Go state. That began 1 ms before goearly's early check (Go-25), so goearly could not help. Fix idea: defer the operator window's whole Go-state render (everything but LIVE's scene) until LIVE's start, as cuelive does for the previews. Name the task first with a Go-only Mac run using the devtools.timeline/v8 categories (N/reports/a24-golive.md, a24-bgblack-crossfade303.md section 6).
- golive (s59-a22-golive c237e1507, review MERGE, not merged: neutral in its Mac proof): the operator window's Go work (LIVE's scene keeper, the Screens previews) waits for LIVE's first moving frame shown, not its rate; it cures the M6 kind (work over LIVE's first frames). An option for alpha.25, together with the item above.
- audio-queue:126 (QA23-PCMLONG-2): CI Mac VM thread starvation of the PCM worker + the utility receiver (N/reports/a24-audioqueue-flake.md: red test, Codex brief, receiver-lag probe). Side finding: captions' speech tap relays through the page's main thread (speech-tap.ts:64-75).
- alpha.25: the Messages picture's foot under the bar of clears in Black on Windows (gate 46176131708; diagnostics lead-1129-083752-63983, lead-1129-141334-77222); un-skip hall-messages.spec.ts:167 in the Black job.
- the ancestor chain for that bug (Windows, Black): logs/lead/a25-messages-black-chain.txt
- alpha.25: at a short window (CI's Windows 1008x681) the sections under LIVE show only ~144 px; a whole Messages picture (182 px) cannot be seen at once.
- alpha.25 NEW (owner, 29 Nov): QA25-FOLDERLIST-1, a folder's own playlist made on drop (questions.md).
- alpha.25 BUG (owner, 29 Nov): QA25-AUDIODROP-1, sound drops mid-video at random (YouTube download), picture fine; hall speakers on a Mac, comes back by itself (QA25-AUDIODROP-2); the hall page's own sound, not the stream path.
- QA25-AUDIODROP: diagnosis reports/a25-audiodrop-diagnosis.md (top: sink churn on HDMI devicechange).
- a25-audiodrop: red spec done (e57729e22, wt/a25-audiodrop; progress reports/a25-audiodrop-progress.md); needs ci-dispatch to accept a25-/s59-a25- names, then CI red evidence, then the fix.
- alpha.25 FLAKE: edit-video-parts.spec.ts:130 (Windows Black): after Add a part (part 9) focus stays on Add a part (gate 3 46223824996).
- capspeed: already in alpha.24 (nothing to merge); the 0.5 s caption latency target is still unmeasured.
