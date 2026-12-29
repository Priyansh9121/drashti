import type { AppearanceNow } from './appearances';
import { arrangementOrDefault } from '../arrangements/arrangements';
import { switchStyleOf } from '../switches/switches';

/*
 * Drawing a page in its appearance (Sessions 39–40): its custom properties on <html>, which app.css's tokens and
 * shadows read, and the attributes the styles follow (data-base: light or dark native parts; data-appearance;
 * data-interface-motion, Session 40; Session 60: data-moving, on or off, data-look-motion, the shown look's motions,
 * data-slow, true on a computer with four logical cores or fewer, and data-chip, unknown until Chromium has said
 * whether it draws with a graphics chip: appearance/LookMotion.tsx reads them; alpha.28, data-layout, the Layout;
 * alpha.31, data-switches, how the on/off switches are drawn: renderer ui/switches/). The preload does it for Drashti's
 * own windows only, before the page draws.
 */

/** The parts of <html> this sets (no DOM types: the preload and the tests both use it). */
export interface AppearanceRoot {
  style: { setProperty(name: string, value: string): void };
  dataset: Record<string, string | undefined>;
}

/** Whether the window is in sight, or hidden or minimised. */
export function markVisible(root: Pick<AppearanceRoot, 'dataset'>, visible: boolean): void {
  root.dataset['windowVisible'] = visible ? 'yes' : 'no';
}

export function drawAppearance(root: AppearanceRoot, now: AppearanceNow): void {
  for (const [name, value] of Object.entries(now.vars)) root.style.setProperty(name, value);
  root.dataset['appearance'] = now.id;
  root.dataset['base'] = now.base;
  // What the colour is made of (approved-colours30.json, `mat`): glass over still silk, or, not said, metal as before.
  root.dataset['material'] = now.vars['--console-mat'] === 'glass' ? 'glass' : 'metal';
  // Whether its keys are of the window's own tone, or dark ones in a light window (`kt`, their words, tells).
  const words = now.vars['--console-kt'] ?? 'initial';
  root.dataset['keyTone'] = words === 'initial' || words === now.vars['--console-tx'] ? 'window' : 'own';
  root.dataset['interfaceMotion'] = now.motion;
  root.dataset['moving'] = now.moving ? 'on' : 'off';
  root.dataset['lookMotion'] = now.look.join(' ');
  root.dataset['slow'] = now.slow ? 'true' : 'false';
  root.dataset['brisk'] = now.brisk ? 'true' : 'false';
  root.dataset['chip'] = now.chip;
  if (now.gpu) root.dataset['perfGpu'] = now.gpu;
  markVisible(root, now.windowVisible !== false);
  // The window's look (alpha.24, QA24-UI-4): "depth" while following the computer (styles/look-depth.css), else "flat".
  root.dataset['windowLook'] = now.depth ? 'depth' : 'flat';
  // The Layout (alpha.28 UI pass): Saral since alpha.30, which styles/layouts.css and each area's layout file key on.
  root.dataset['layout'] = now.layout;
  root.dataset['arrangement'] = arrangementOrDefault(now.arrangement);
  root.dataset['switches'] = switchStyleOf(now.switches);
}
