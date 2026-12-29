import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_STAGE_BOXES, newStageBox } from '../../../shared/stage/stage-layouts';
import type { StageLayout } from '../../../shared/stage/stage-layouts';
import {
  addBox,
  bindStageTimerToBox,
  change,
  closeStageLayouts,
  deleteBox,
  duplicate,
  isDirty,
  lastStep,
  remove,
  save,
  show,
  STANDARD,
  startLayout,
  templateMade,
  undoStage,
  useStageLayouts,
} from './stage-layouts-store';

it('the editor keeps its own media background through saved Undo and Duplicate', async () => {
  const picture = { mediaId: 'placeholder-picture', kind: 'image', fit: 'fit' } as const;
  const video = { mediaId: 'placeholder-video', kind: 'video', fit: 'fill' } as const;
  const original: StageLayout = {
    id: 'placeholder-layout',
    name: 'Placeholder stage',
    background: '#123456',
    backgroundMedia: picture,
    boxes: [],
  };
  let listed = [original];
  const written: Omit<StageLayout, 'id'>[] = [];
  (globalThis as { window?: unknown }).window = {
    drashti: {
      stageLayouts: {
        save: (id: string | null, definition: Omit<StageLayout, 'id'>) => {
          written.push(definition);
          const chosen = id ?? 'placeholder-copy';
          listed = [...listed.filter((l) => l.id !== chosen), { id: chosen, ...definition }];
          return Promise.resolve({ ok: true, layouts: listed, id: chosen });
        },
      },
    },
  };
  try {
    useStageLayouts.setState({ layouts: listed, open: true, steps: [], problem: null });
    show(original.id);
    expect(useStageLayouts.getState().editing?.backgroundMedia).toEqual(picture);
    change((e) => ({ ...e, backgroundMedia: video }), 'Changed background');
    expect(await save()).toBe(true);
    expect(written[0]?.backgroundMedia).toEqual(video);
    expect(await undoStage()).toBe(true);
    expect(written[1]?.backgroundMedia).toEqual(picture);
    expect(useStageLayouts.getState().editing?.backgroundMedia).toEqual(picture);
    expect(await duplicate()).toBe(true);
    expect(written[2]?.backgroundMedia).toEqual(picture);
    expect(useStageLayouts.getState().editing?.id).toBe('placeholder-copy');
    expect(useStageLayouts.getState().editing?.backgroundMedia).toEqual(picture);
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

it('an Undo the library refuses for now stays, and pressed again it takes the layout away (alpha.31)', async () => {
  const REFUSED = { ok: false, message: 'Placeholder: the drive is full.', again: true };
  const answers: unknown[] = [REFUSED, { ok: true, layouts: [], id: 'placeholder-layout' }];
  (globalThis as { window?: unknown }).window = {
    drashti: {
      stageLayouts: {
        remove: () => Promise.resolve(answers.shift()),
        choose: () => Promise.resolve({ ok: true, layouts: [] }),
      },
    },
  };
  try {
    useStageLayouts.setState({ layouts: [], open: true, steps: [], problem: null });
    templateMade({ id: 'placeholder-layout', name: 'Placeholder stage' }, null, null);
    const step = lastStep(useStageLayouts.getState());
    expect(await undoStage(), 'nothing was undone').toBe(false);
    expect(useStageLayouts.getState()).toMatchObject({ steps: [step], problem: REFUSED.message });
    expect(await undoStage()).toBe(true);
    expect(useStageLayouts.getState()).toMatchObject({ steps: [], problem: null });
    // Refused as the editor is closed: nothing old is offered as it opens again.
    answers.push(REFUSED);
    templateMade({ id: 'placeholder-layout', name: 'Placeholder stage' }, null, null);
    const waiting = undoStage();
    closeStageLayouts();
    await waiting;
    expect(useStageLayouts.getState().steps).toEqual([]);
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

/* Adding a box in the stage layout editor (Session 50: the audience picture goes under the others). */

describe('a box added in the stage layout editor', () => {
  beforeEach(() => {
    useStageLayouts.setState({
      layouts: [],
      open: true,
      shownId: 'placeholder-layout',
      editing: {
        id: 'placeholder-layout',
        name: 'Placeholder layout',
        background: '#000000',
        boxes: [newStageBox('stageMessage', 'message'), newStageBox('clock', 'clock')],
      },
      saved: null,
      boxId: null,
      problem: null,
    });
  });

  it('is the audience picture under the boxes already there, so they draw over it; any other on top; chosen', () => {
    addBox('audience');
    let s = useStageLayouts.getState();
    expect(s.editing?.boxes.map((b) => b.kind)).toEqual(['audience', 'stageMessage', 'clock']);
    expect(s.boxId).toBe(s.editing?.boxes[0]?.id);
    addBox('timer');
    s = useStageLayouts.getState();
    expect(s.editing?.boxes.map((b) => b.kind)).toEqual(['audience', 'stageMessage', 'clock', 'timer']);
    expect(s.boxId).toBe(s.editing?.boxes[3]?.id);
    // Each new box has an id of its own.
    expect(new Set(s.editing?.boxes.map((b) => b.id)).size).toBe(4);
  });

  it('is not added past the most a layout holds', () => {
    const full = Array.from({ length: MAX_STAGE_BOXES }, (_, i) => newStageBox('text', `text-${String(i)}`));
    useStageLayouts.setState((s) => ({ editing: s.editing ? { ...s.editing, boxes: full } : null }));
    addBox('audience');
    expect(useStageLayouts.getState().editing?.boxes).toEqual(full);
    expect(useStageLayouts.getState().boxId).toBeNull();
  });
});

/* Session 55: every step in the stage layout editor has Undo; a box deleted by its button, Delete or Backspace too. */

describe('Undo in the stage layout editor (Session 55)', () => {
  const editing = {
    id: 'placeholder-layout',
    name: 'Placeholder layout',
    background: '#000000',
    boxes: [newStageBox('stageMessage', 'message'), newStageBox('clock', 'clock')],
  };

  beforeEach(() => {
    useStageLayouts.setState({
      layouts: [{ ...editing }],
      open: true,
      shownId: 'placeholder-layout',
      editing,
      saved: editing,
      boxId: 'clock',
      problem: null,
      steps: [],
    });
  });

  it('a box deleted comes back where it was, chosen again, with one Undo', async () => {
    deleteBox('clock');
    let s = useStageLayouts.getState();
    expect(s.editing?.boxes.map((b) => b.id)).toEqual(['message']);
    expect(s.boxId).toBeNull();
    expect(lastStep(s)?.text).toBe('Deleted the box Clock');
    expect(await undoStage()).toBe(true);
    s = useStageLayouts.getState();
    expect(s.editing?.boxes.map((b) => b.id)).toEqual(['message', 'clock']);
    expect(s.editing).toBe(editing);
    expect(s.steps).toEqual([]);
    expect(await undoStage()).toBe(false);
  });

  it('takes back each change in turn, latest first; changes to one field in a row are one step', async () => {
    addBox('timer');
    deleteBox('message');
    change((e) => ({ ...e, name: 'Placeholder r' }), 'Changed the name');
    change((e) => ({ ...e, name: 'Placeholder renamed' }), 'Changed the name');
    expect(useStageLayouts.getState().steps.map((x) => x.text)).toEqual([
      'Added the box Timer',
      'Deleted the box Stage message',
      'Changed the name',
    ]);
    await undoStage();
    expect(useStageLayouts.getState().editing?.name).toBe('Placeholder layout');
    await undoStage();
    expect(useStageLayouts.getState().editing?.boxes.map((b) => b.kind)).toEqual([
      'stageMessage',
      'clock',
      'timer',
    ]);
    await undoStage();
    expect(useStageLayouts.getState().editing).toBe(editing);
  });

  it('a change to the list is taken back by what it says: the layout deleted is put back in its place, chosen again', async () => {
    const calls: unknown[][] = [];
    const listed = [{ ...editing }];
    (globalThis as { window?: unknown }).window = {
      drashti: {
        stageLayouts: {
          remove: (id: string) => {
            calls.push(['remove', id]);
            return Promise.resolve({ ok: true, layouts: [], id });
          },
          restore: (layout: unknown, at: number, chosen: boolean) => {
            calls.push(['restore', layout, at, chosen]);
            return Promise.resolve({ ok: true, layouts: listed, id: 'placeholder-layout' });
          },
        },
      },
    };
    try {
      expect(await remove(() => 'placeholder-layout')).toBe(true);
      expect(useStageLayouts.getState().shownId).toBe(STANDARD);
      expect(lastStep(useStageLayouts.getState())?.text).toBe('Deleted “Placeholder layout”');
      await undoStage();
      expect(calls).toEqual([
        ['remove', 'placeholder-layout'],
        ['restore', { ...editing }, 0, true],
      ]);
      expect(useStageLayouts.getState().shownId).toBe('placeholder-layout');
    } finally {
      delete (globalThis as { window?: unknown }).window;
    }
  });
});

describe('a layout changed while it is being saved (alpha.33)', () => {
  const kept: StageLayout = {
    id: 'placeholder-layout',
    name: 'Placeholder stage',
    background: '#112233',
    boxes: [newStageBox('clock', 'clock')],
  };
  const other: StageLayout = { ...kept, id: 'placeholder-other', name: 'Placeholder other' };
  let answer: () => void;
  beforeEach(() => {
    let listed = [kept, other];
    (globalThis as { window?: unknown }).window = {
      drashti: {
        stageLayouts: {
          save: (id: string | null, definition: Omit<StageLayout, 'id'>) =>
            new Promise((done) => {
              answer = () => {
                const saved = { id: id ?? 'placeholder-new', ...definition };
                listed = [...listed.filter((l) => l.id !== saved.id), saved];
                done({ ok: true, layouts: listed, id: saved.id });
              };
            }),
        },
      },
    };
    useStageLayouts.setState({ layouts: listed, open: true, steps: [], problem: null });
    show(kept.id);
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    closeStageLayouts();
  });
  const shown = () => useStageLayouts.getState();

  it('keeps the change made meanwhile, to be saved, with its own Undo and then the save’s', async () => {
    change((e) => ({ ...e, background: '#000000' }), 'Changed the background');
    const saving = save();
    addBox('current');
    const meanwhile = shown().editing;
    answer();
    expect(await saving).toBe(true);
    expect(shown().editing).toEqual(meanwhile);
    expect(shown().saved?.boxes).toHaveLength(1);
    expect(isDirty(shown())).toBe(true);
    expect(shown().steps.map((x) => x.kind)).toEqual(['saved', 'draft']);
    await undoStage();
    expect(shown().editing).toEqual(shown().saved);
    // The save itself, taken back as before.
    const undone = undoStage();
    answer();
    expect(await undone).toBe(true);
    expect(shown().editing?.background).toBe('#112233');
  });

  it('gives a new one its id, the change made meanwhile kept', async () => {
    startLayout('Placeholder new', [newStageBox('clock', 'clock')]);
    const saving = save();
    addBox('current');
    answer();
    await saving;
    expect(shown().shownId).toBe('placeholder-new');
    expect(shown().editing).toMatchObject({ id: 'placeholder-new' });
    expect(shown().editing?.boxes).toHaveLength(2);
    await undoStage();
    expect(shown().editing).toMatchObject({ id: 'placeholder-new' });
    expect(shown().editing?.boxes).toHaveLength(1);
  });

  it('leaves another layout shown since as it is, its changes too', async () => {
    change((e) => ({ ...e, background: '#000000' }));
    const saving = save();
    show(other.id);
    change((e) => ({ ...e, background: '#445566' }));
    answer();
    await saving;
    expect(shown().editing).toMatchObject({ id: other.id, background: '#445566' });
  });
});

describe('a separate timer created for a stage box', () => {
  beforeEach(() => {
    useStageLayouts.setState({
      editing: {
        id: 'stage-layout',
        name: 'Placeholder stage',
        background: '#112233',
        boxes: [
          { ...newStageBox('timer', 'stage-timer'), timerId: 'old-stage-timer' },
          newStageBox('clock', 'clock'),
        ],
      },
      steps: [],
      problem: null,
    });
  });
  it('changes only its own timer binding and supports draft Undo', async () => {
    const before = useStageLayouts.getState().editing;
    expect(bindStageTimerToBox('stage-layout', 'stage-timer', 'new-stage-timer')).toBe(true);
    expect(useStageLayouts.getState().editing?.boxes[0]?.timerId).toBe('new-stage-timer');
    expect(useStageLayouts.getState().editing?.background).toBe('#112233');
    expect(useStageLayouts.getState().editing?.boxes[1]).toBe(before?.boxes[1]);
    await undoStage();
    expect(useStageLayouts.getState().editing).toEqual(before);
  });
  it('never attaches a late creation to a different layout, removed box or non-timer box', () => {
    const before = useStageLayouts.getState().editing;
    for (const [layout, box] of [
      ['another-layout', 'stage-timer'],
      ['stage-layout', 'gone'],
      ['stage-layout', 'clock'],
    ])
      expect(bindStageTimerToBox(layout ?? '', box ?? '', 'new-stage-timer')).toBe(false);
    expect(useStageLayouts.getState().editing).toBe(before);
    expect(useStageLayouts.getState().steps).toEqual([]);
  });
});
