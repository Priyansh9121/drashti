import { act, Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import type { RowTrimView } from '../../../../shared/video-and-sound/trim';
import { useWords } from '../../library/words/words-store';
import { WordsEditor } from '../../library/words/WordsEditor';
import { useMarkersDialog } from '../../markers/markers-dialog';
import { MarkersDialog } from '../../markers/MarkersDialog';
import { usePipLayouts } from '../../pip-layouts/pip-layouts-store';
import { PipLayoutEditor } from '../../pip-layouts/PipLayoutEditor';
import { useStageLayouts } from '../../stage/stage-layouts-store';
import { StageLayoutEditor } from '../../stage/StageLayoutEditor';

/*
 * Each dialog of the operator window with changes not saved tells main, asks when a quit does, and says how that ended
 * (alpha.31: a quit with nothing on the screens threw a stage layout, a Picture in Picture layout and a file's markers
 * away unasked). The real dialogs in a real React root; only what they draw is left out.
 */

interface Asked {
  onKeepEditing: () => void;
  onSave: () => void;
  onThrowAway: () => void;
}
const drawn = vi.hoisted(() => ({ body: null }));
vi.mock('./KeepChanges', () => ({ KeepChangesDialog: () => null, settingsChanged: () => 1 }));
vi.mock('./Dialog', () => ({
  Dialog: ({ children }: { children: ReactNode }) => {
    drawn.body = children;
    return null;
  },
}));

/** The first element drawn that is `right`, however deep. */
function drawnElement(
  node: ReactNode,
  right: (el: ReactElement<Record<string, unknown>>) => boolean,
): Record<string, unknown> | null {
  for (const el of Children.toArray(node)) {
    if (!isValidElement<Record<string, unknown>>(el)) continue;
    const found = right(el) ? el.props : drawnElement(el.props['children'] as ReactNode, right);
    if (found) return found;
  }
  return null;
}
const question = (): Asked | null =>
  drawnElement(drawn.body as ReactNode, (el) => 'onThrowAway' in el.props) as Asked | null;

const media: MediaSummary = {
  id: 'm1',
  name: 'Placeholder clip',
  kind: 'video',
  missing: false,
  unplayable: null,
  format: null,
  convertedTo: null,
};
const trim: RowTrimView = {
  kind: 'video',
  itemId: 'i1',
  mediaId: 'm1',
  sourceId: 'm1',
  sourceName: 'Placeholder clip',
  canReset: false,
  markers: { startMs: null, endMs: null, markers: [] },
};
const typeStart = () => {
  const field = drawnElement(
    drawn.body as ReactNode,
    (el) => el.props['data-testid'] === 'markers-start',
  ) as { onChange: (e: unknown) => void } | null;
  field?.onChange({ target: { value: '0:01.0' } });
};
/** The markers' dialog as the operator window has it (operator/LazyDialogs.tsx): there while a file is open in it. */
function Markers() {
  const { media, trim } = useMarkersDialog();
  return media && <MarkersDialog media={media} trim={trim} copies />;
}
const pipLayout = { id: 'p1', name: 'Placeholder', background: '#000000', boxes: [] };
const stageLayout = { id: 's1', name: 'Placeholder', background: '#000000', boxes: [] };
const changed = { name: 'Placeholder changed' };

/** What a save is answered with, when the test says so. */
let answer: (result: unknown) => void = () => undefined;
const saves = () =>
  new Promise((resolve) => {
    answer = resolve;
  });
let told: [string, boolean][] = [];
let asks = new Set<(what: string) => void>();

const dialogs: { what: string; draw: ReactElement; open?: () => void; edit: () => void; saved: object }[] = [
  {
    what: 'words',
    draw: <WordsEditor platform="darwin" />,
    edit: () => useWords.setState({ open: true, text: 'Placeholder words' }),
    saved: { ok: true, id: 'x' },
  },
  {
    what: 'stageLayout',
    draw: <StageLayoutEditor />,
    edit: () =>
      useStageLayouts.setState({
        open: true,
        shownId: 's1',
        saved: stageLayout,
        editing: { ...stageLayout, ...changed },
      }),
    saved: { ok: true, id: 's1', layouts: [{ ...stageLayout, ...changed }] },
  },
  {
    what: 'pipLayout',
    draw: <PipLayoutEditor />,
    edit: () =>
      usePipLayouts.setState({
        open: true,
        shownId: 'p1',
        saved: pipLayout,
        editing: { ...pipLayout, ...changed },
      }),
    saved: { ok: true, id: 'p1', state: { own: [{ ...pipLayout, ...changed }], chosenId: 'p1' } },
  },
  {
    what: 'markers',
    draw: <Markers />,
    open: () => useMarkersDialog.setState({ media, trim: null }),
    edit: typeStart,
    saved: { ok: true },
  },
  {
    what: 'trim',
    draw: <Markers />,
    open: () => useMarkersDialog.setState({ media, trim }),
    edit: typeStart,
    saved: { ok: true },
  },
];

let root: Root;
const turn = (happens: () => void) =>
  act(async () => {
    happens();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

beforeEach(async () => {
  told = [];
  asks = new Set();
  Object.assign(drawn, { body: null });
  const quiet = { addEventListener: () => undefined, removeEventListener: () => undefined };
  const page: Record<string, unknown> = {
    nodeType: 9,
    ...quiet,
    activeElement: null,
    defaultView: globalThis,
    documentElement: { dataset: {} },
    createElement: () => ({ style: {}, setAttribute: () => undefined }),
  };
  /** Anything else a dialog asks main for: never answered. */
  const never: unknown = Object.assign(() => undefined, {
    then: () => never,
    catch: () => never,
    finally: () => never,
  });
  const main: Record<string, Record<string, unknown>> = {
    drafts: {
      dirty: (what: string, dirty: boolean) => {
        told.push([what, dirty]);
        return Promise.resolve(null);
      },
      onAskClose: (listener: (what: string) => void) => {
        asks.add(listener);
        return () => asks.delete(listener);
      },
    },
    library: { newFromWords: saves },
    stageLayouts: { save: saves },
    pip: { saveLayout: saves },
    media: {
      markers: () => Promise.resolve({ startMs: null, endMs: null, markers: [] }),
      setMarkers: saves,
      applyRowTrim: saves,
    },
  };
  const drashti = new Proxy(main, {
    get: (groups, group: string) =>
      new Proxy(groups[group] ?? {}, { get: (methods, name: string) => methods[name] ?? (() => never) }),
  });
  for (const [name, value] of Object.entries({
    ...quiet,
    window: globalThis,
    document: page,
    drashti,
    HTMLIFrameElement: class {
      readonly src = '';
    },
    matchMedia: () => ({ matches: false, ...quiet }),
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    vi.stubGlobal(name, value);
  const { createRoot } = await import('react-dom/client');
  root = createRoot({
    nodeType: 1,
    nodeName: 'DIV',
    tagName: 'DIV',
    namespaceURI: 'http://www.w3.org/1999/xhtml',
    ownerDocument: page,
    ...quiet,
  } as unknown as Element);
}, 60_000);
afterEach(async () => {
  await turn(() => {
    root.unmount();
  });
  useWords.setState(useWords.getInitialState());
  useStageLayouts.setState(useStageLayouts.getInitialState());
  usePipLayouts.setState(usePipLayouts.getInitialState());
  useMarkersDialog.setState(useMarkersDialog.getInitialState());
  vi.unstubAllGlobals();
});

describe.each(dialogs)('$what, with changes not saved, as Drashti is asked to quit', (dialog) => {
  /** Drawn, changed, and asked by main, which has been told of the changes. */
  const asked = async () => {
    await turn(() => {
      dialog.open?.();
      root.render(dialog.draw);
    });
    await turn(dialog.edit);
    expect(told.at(-1), 'main is told').toEqual([dialog.what, true]);
    await turn(() => {
      for (const ask of asks) ask('another');
    });
    expect(question(), 'another dialog’s question is not its').toBeNull();
    await turn(() => {
      for (const ask of asks) ask(dialog.what);
    });
    expect(question(), 'it asks').not.toBeNull();
    told = [];
  };

  it('Keep editing calls the quit off', async () => {
    await asked();
    await turn(() => question()?.onKeepEditing());
    expect(told).toEqual([[dialog.what, true]]);
    expect(question()).toBeNull();
  });

  it('Throw them away lets it go on', async () => {
    await asked();
    await turn(() => question()?.onThrowAway());
    expect(told.at(-1)).toEqual([dialog.what, false]);
    expect(told).not.toContainEqual([dialog.what, true]);
  });

  it('Save changes lets it go on once saved, never before', async () => {
    await asked();
    await turn(() => question()?.onSave());
    expect(told, 'it waits for the save').toEqual([]);
    await turn(() => {
      answer(dialog.saved);
    });
    expect(told.at(-1)).toEqual([dialog.what, false]);
    expect(told).not.toContainEqual([dialog.what, true]);
  });

  it('a save refused calls it off', async () => {
    await asked();
    await turn(() => question()?.onSave());
    await turn(() => {
      answer({ ok: false, message: 'Placeholder refusal' });
    });
    expect(told).toEqual([[dialog.what, true]]);
  });

  it('gone from the page, it holds no quit', async () => {
    await asked();
    await turn(() => root.render(null));
    expect(told).toEqual([[dialog.what, false]]);
  });
});

it('a stage layout changed while its editor is closed holds no quit: nobody would see the question', async () => {
  await turn(() => {
    useStageLayouts.setState({ open: false, saved: stageLayout, editing: { ...stageLayout, ...changed } });
    root.render(<StageLayoutEditor />);
  });
  expect(told).not.toContainEqual(['stageLayout', true]);
});
