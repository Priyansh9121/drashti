import { reworkFrame29, reworkItem29, type ReworkPhase29 } from './lower-third-rework-lt4-29';
import { registerRework29, reworkValuesToPose29 } from './lower-third-rework-29';

/** Which authored part feeds which reviewed pose slot (the view has panel, accent, flare + name/role). */
const SLOTS: Readonly<Record<string, { panel: string; accent: string; flare: string }>> = {
  'swap-cross': { panel: 'p2', accent: 'p0', flare: 'p3' },
  'plate-shutter': { panel: 'p0', accent: 'p1', flare: 'p2' },
  'plate-slant': { panel: 'p0', accent: 'p2', flare: 'p1' },
  'plate-drop': { panel: 'p1', accent: 'p2', flare: 'p0' },
};

for (const [id, slots] of Object.entries(SLOTS)) {
  const item = reworkItem29(id);
  if (!item) continue;
  registerRework29({
    id,
    inMs: item.phases.in.durationMs,
    outMs: item.phases.out.durationMs,
    pose(phase, ms) {
      const authored: ReworkPhase29 = phase === 'still' ? 'loop' : phase;
      const time = phase === 'still' ? ms % item.phases.loop.durationMs : ms;
      const values = reworkFrame29(item, authored, time, { movement: 'normal', reduced: false });
      return {
        panel: reworkValuesToPose29(values.get(slots.panel)),
        accent: reworkValuesToPose29(values.get(slots.accent)),
        flare: reworkValuesToPose29(values.get(slots.flare)),
        name: reworkValuesToPose29(values.get('name')),
        role: reworkValuesToPose29(values.get('role')),
      };
    },
  });
}
