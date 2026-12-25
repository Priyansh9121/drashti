import { describe, expect, it } from 'vitest';
import { parseEngineCommand } from '../../../shared/engine/commands';
import { SIMPLE_MODE_REFUSAL, SIMPLE_MODE_REFUSED_COMMANDS } from '../../../shared/controls/mode';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';
import {
  builtInPipLayout,
  findPipLayout,
  newPipLayout,
  PIP_SIDE_BY_SIDE,
  PIP_SLIDES_BIG,
  PIP_SPEAKER_BIG,
  type PipLayout,
} from '../../../shared/pip/pip-layouts';
import { ShowEngine } from '../show/show-engine';
import { makeSource, RecordingTransport } from '../show/testing';

/*
 * P10 (alpha.28): the box up carries its layout (PipLayer.layout, its id the engine's layoutId), looked up by the main
 * process by its id among the built-ins and the operator's own, never taken from a page. Slides big is the box as it
 * always was: no layout on it. Placeholder names only.
 */

const CAMERA = { id: 'in-1', name: 'Input 1', device: 'Placeholder capture device', fit: 'fit' as const };
const KATHA: PipLayout = newPipLayout('own-1', 'Placeholder layout');
const SIDE = builtInPipLayout('side-by-side');
const BIG = builtInPipLayout('speaker-big');

function setup(options: { chosen?: string; simple?: boolean } = {}) {
  let clock = 1000;
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => (clock += 10), undefined, {
    mediaKind: () => null,
    videoInput: (id) => (id === 'in-1' ? CAMERA : null),
    pipPlace: () => DEFAULT_PIP_PLACE,
    pipLayout: (id) => findPipLayout(id, [KATHA]),
    pipLayoutChosen: () => options.chosen ?? PIP_SLIDES_BIG,
    refuse: (c) =>
      options.simple === true && SIMPLE_MODE_REFUSED_COMMANDS.includes(c.type) ? SIMPLE_MODE_REFUSAL : null,
    schedule: () => () => undefined,
  });
  return { engine };
}

const camera = { kind: 'input', inputId: 'in-1' } as const;

describe('a layout on the box up', () => {
  it('Slides big puts no layout on the box: it is drawn as it always was', () => {
    const { engine } = setup();
    expect(engine.dispatch({ type: 'showPip', source: camera })).toMatchObject({ ok: true });
    expect(engine.current.layers.pip).not.toHaveProperty('layout');
    engine.dispatch({ type: 'hidePip' });
    engine.dispatch({ type: 'showPip', source: camera, layoutId: PIP_SLIDES_BIG });
    expect(engine.current.layers.pip).not.toHaveProperty('layout');
  });

  it('a box put up goes in the layout asked for, else the one chosen in the library', () => {
    const { engine } = setup({ chosen: PIP_SPEAKER_BIG });
    engine.dispatch({ type: 'showPip', source: camera });
    expect(engine.current.layers.pip?.layout).toEqual(BIG);
    engine.dispatch({ type: 'hidePip' });
    engine.dispatch({ type: 'showPip', source: camera, layoutId: 'own-1' });
    expect(engine.current.layers.pip?.layout).toEqual(KATHA);
  });

  it('a layout that is not in the list is refused, and nothing changes', () => {
    const { engine } = setup();
    const r = engine.dispatch({ type: 'showPip', source: camera, layoutId: 'gone' });
    expect(r).toMatchObject({ ok: false, error: 'unknown-item' });
    expect(engine.current.layers.pip).toBeNull();
  });

  it('Change layout moves the box up into another, from now, keeping how it was for the glide', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'showPip', source: camera });
    engine.dispatch({ type: 'swapPip' });
    const was = engine.current.layers.pip;
    expect(engine.dispatch({ type: 'setPipLayout', layoutId: PIP_SIDE_BY_SIDE })).toMatchObject({
      ok: true,
      changed: true,
    });
    const box = engine.current.layers.pip;
    expect(box?.layout).toEqual(SIDE);
    // Swap means another thing in a layout (the boxes change places): a box moved into one starts unswapped.
    expect(box?.swapped).toBe(false);
    expect(box?.source).toEqual(was?.source);
    expect(box?.shownAt).toBe(was?.shownAt);
    expect(box?.changed).toEqual({ at: expect.any(Number) as number, place: was?.place, swapped: true });
    // From one layout to another: the one it was in goes with it.
    engine.dispatch({ type: 'setPipLayout', layoutId: PIP_SPEAKER_BIG });
    expect(engine.current.layers.pip?.layout).toEqual(BIG);
    expect(engine.current.layers.pip?.changed?.layout).toEqual(SIDE);
    // Back to Slides big: no layout on it.
    engine.dispatch({ type: 'setPipLayout', layoutId: PIP_SLIDES_BIG });
    expect(engine.current.layers.pip).not.toHaveProperty('layout');
    expect(engine.current.layers.pip?.changed?.layout).toEqual(BIG);
  });

  it('the same layout again changes nothing; with no box up there is nothing to change', () => {
    const { engine } = setup();
    expect(engine.dispatch({ type: 'setPipLayout', layoutId: PIP_SIDE_BY_SIDE })).toMatchObject({
      ok: false,
      error: 'no-pip',
    });
    engine.dispatch({ type: 'showPip', source: camera, layoutId: PIP_SIDE_BY_SIDE });
    const box = engine.current.layers.pip;
    expect(engine.dispatch({ type: 'setPipLayout', layoutId: PIP_SIDE_BY_SIDE })).toMatchObject({
      ok: true,
      changed: false,
    });
    expect(engine.current.layers.pip).toBe(box);
    expect(engine.dispatch({ type: 'setPipLayout', layoutId: 'gone' })).toMatchObject({
      ok: false,
      error: 'unknown-item',
    });
  });

  it('putting the same picture up again in another layout moves it there, its video carrying on', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'showPip', source: camera });
    const shownAt = engine.current.layers.pip?.shownAt;
    engine.dispatch({ type: 'showPip', source: camera, layoutId: PIP_SPEAKER_BIG });
    expect(engine.current.layers.pip).toMatchObject({ layout: BIG, shownAt });
    expect(engine.current.layers.pip?.changed).toBeDefined();
  });

  it('Swap and moving the box keep its layout, and keep it in how it was', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'showPip', source: camera, layoutId: PIP_SPEAKER_BIG });
    engine.dispatch({ type: 'swapPip' });
    expect(engine.current.layers.pip).toMatchObject({ layout: BIG, swapped: true });
    expect(engine.current.layers.pip?.changed).toMatchObject({ swapped: false, layout: BIG });
  });

  it('is a command a page sends by the layout’s id only, and Simple Mode refuses it', () => {
    expect(parseEngineCommand({ type: 'setPipLayout', layoutId: 'side-by-side' })).toEqual({
      ok: true,
      command: { type: 'setPipLayout', layoutId: 'side-by-side' },
    });
    expect(parseEngineCommand({ type: 'setPipLayout', layoutId: '' }).ok).toBe(false);
    expect(parseEngineCommand({ type: 'setPipLayout', layoutId: 'x'.repeat(129) }).ok).toBe(false);
    expect(parseEngineCommand({ type: 'setPipLayout', layout: SIDE }).ok).toBe(false);
    expect(parseEngineCommand({ type: 'showPip', source: camera, layoutId: 'x'.repeat(129) }).ok).toBe(false);
    const { engine } = setup({ simple: true });
    expect(engine.dispatch({ type: 'setPipLayout', layoutId: PIP_SIDE_BY_SIDE })).toMatchObject({
      ok: false,
    });
  });
});
