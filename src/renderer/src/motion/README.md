# Motion contract

Import from `motion/index.ts`. Audience and stage rendering stays in the existing pure frame functions: React draws
their transform, opacity and rect clips. Never attach anime.js to those DOM nodes. Pictures and backgrounds only
dissolve. The numeric timeline helper has no DOM target or clock; it can supply deterministic values when needed.

`resolveSlideMotion(requested, policy)` returns the requested kind in Bold, and `dissolve` in Calm, in Reduced and with
`prefersReducedMotion`. Since alpha.31 a slide change a volunteer chose is asked for as Bold on a Calm screen too
(`render/catalogue-motion.ts`, `playsAsChosen31`). Kirtan `words` and `crash-zoom` requests become `lines` in Bold. Set
`wordByWord` for another word-by-word kind and `requiresKirtan` for Refrain hold. The transition registry belongs to
the transition workers; this module neither registers kinds nor changes the model.

The setting presents Bold / Calm / Reduced while preserving the existing persisted `lively` / `calm` / `off`
values. `readMotionMode` reads that dataset and the system preference at use time. The saved choice is unchanged by
the system preference. `motionColour(element, '--token')` reads a CSS token on the actual zone, with no palette of
its own. Missing tokens return an empty string so callers can omit that decoration.

`subscribeReducedMotion(changed)` subscribes to the computer preference and returns its listener cleanup. The
Motion setting uses it with React's external-store hook so its note updates while the sheet stays open.

`createMotionController()` owns one independent effect. `replace(start)` synchronously commits the old effect and
starts the new one. Each handle must implement synchronous `commit()` (draw the end state and release playback)
and `cancel()` (release playback). Neither is a promise. `commit()` and `cancel()` detach first and are idempotent;
reentrant replacement cannot resurrect an older effect. Advance show state first, then replace its decoration.

`createValueTimeline(initial, build)` uses pinned anime.js 4.5.0 on a fresh numeric object. Build explicit from/to
tweens on the supplied paused timeline. `sample(elapsedMs)` seeks without callbacks and returns a fresh snapshot;
`commit()` samples the end; `cancel()` releases the timeline. The engine's `shownAt` remains the audience clock.
No module starts an animation on import or window opening. Operator motion callers must keep the existing opening,
graphics-chip, quiet-show and reduced-motion guards. UI motions U1–U15 belong to the later integration wave.
