import { describe, expect, it } from 'vitest';
import type { ScreensSnapshot } from '../../../shared/screens/screens';
import { cameOn31, placesOf31 } from './screen-light';

type State = ScreensSnapshot['status'][number]['state'];
/** A hall of an audience, a stage and a stream screen, each in the state it is given. */
const hall = (states: { hall?: State; stage?: State; stream?: State }): ScreensSnapshot =>
  ({
    displays: [],
    groups: [
      { id: 'a', role: 'audience', screens: [{ id: 'hall' }] },
      { id: 's', role: 'stage', screens: [{ id: 'stage' }] },
      { id: 'y', role: 'stream', screens: [{ id: 'stream' }] },
    ],
    status: Object.entries(states).map(([screenId, state], i) => ({ screenId, state, displayId: 7 + i })),
    nodes: [],
    uses: [],
  }) as unknown as ScreensSnapshot;

describe('which screen has just come on', () => {
  it('is one that shows now and did not: plugged in, or new', () => {
    expect(cameOn31(hall({ hall: 'missing-display' }), hall({ hall: 'showing' }))).toEqual([
      { role: 'audience', displayId: 7 },
    ]);
    expect(cameOn31(hall({ hall: 'showing' }), hall({ hall: 'showing', stage: 'showing' }))).toEqual([
      { role: 'stage', displayId: 8 },
    ]);
  });

  it('is none that showed already, went, stopped, or is only drawn for the stream', () => {
    const on = hall({ hall: 'showing' });
    expect(cameOn31(on, hall({ hall: 'showing' }))).toEqual([]);
    expect(cameOn31(on, hall({ hall: 'missing-display', stage: 'stopped' }))).toEqual([]);
    expect(cameOn31(on, hall({ hall: 'showing', stage: 'unassigned', stream: 'showing' }))).toEqual([]);
  });

  it('is none as the window first hears of the screens', () => {
    expect(cameOn31(null, hall({ hall: 'showing' }))).toEqual([]);
    expect(cameOn31(hall({ hall: 'showing' }), null)).toEqual([]);
  });

  it('is shown at its card, then at its display’s row', () => {
    expect(placesOf31({ role: 'stage', displayId: 8 })).toEqual([
      "[data-testid='screens-card-stage']",
      "[data-testid='display-row'][data-display-id='8']",
    ]);
    // A node's screen has no display of this computer.
    expect(placesOf31({ role: 'audience', displayId: null })).toEqual([
      "[data-testid='screens-card-projector']",
    ]);
  });
});
