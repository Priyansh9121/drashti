# Motion

Three parts of the app's motion live here.

**The slide motion policy** (`policy.ts`) is the only module here the audience renderers may import (the lint's
`no-restricted-imports`; `tests/rules/code/motion-boundary.test.ts`). It is pure selection, and the audience renderers stay
the sole writers of their frame styles. `resolveSlideMotion(requested, policy)` returns:

- the requested kind in Bold;
- `dissolve` in Calm, in Reduced and with `prefersReducedMotion`; a slide change a volunteer chose is asked for as Bold
  on a Calm screen too since alpha.31 (`render/transition/catalogue-motion.ts`, `playsAsChosen31`);
- `lines` for a kirtan's `words` and `crash-zoom` in Bold, and for any `wordByWord` kind;
- `focus-pull` for a kind that `requiresKirtan`, on a slide that is not a kirtan's.

The transition registry stays the transition workers'; this module neither registers kinds nor changes the model.

**The computer's preference** (`policy.ts` too): `systemPrefersReducedMotion()` reads it at use time, and
`subscribeReducedMotion(changed)` hears it change and returns its cleanup. A page or a dialog that must follow it asks
`usePageReducedMotion` (`render/slide/page-reduced-motion.ts`). The saved choice (`lively` / `calm` / `off`, shown as Bold / Calm / Reduced) is never changed by it.

**The operator's own motion** (`operator-*.ts` and `operator-motion.css`): the approved operator effects (M1-01 to M1-12,
D-01 and D-02) under one runtime with one budget, installed on the operator window only (`installOperatorMotion`,
`operator/main.tsx`). The editor window's toggles have their own (`editor-toggle-*`, `installEditorToggleMotion` in
`editor/window/main.tsx`). No module here starts an animation on import or as a window opens, and none paints the
audience's screens.
