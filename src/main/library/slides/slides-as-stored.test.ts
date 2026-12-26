import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { withChangeForAll } from '../../../renderer/src/editor/tools/slide-changes';
import { IPC } from '../../../shared/bridge/ipc';
import type { Transition } from '../../../shared/slides/model';
import {
  type EditDoc,
  type EditSlidesResult,
  isWhole,
  onlyChanged,
  type SaveSlidesResult,
  type SentDoc,
  slidesOf,
} from '../../../shared/decks/slide-edit';
import { DEFAULT_THEME } from '../../../shared/slides/themes';
import { PresentationRepo } from '../../db/library/presentations';
import { SettingsRepo } from '../../db/base/settings';
import { sourceWrite } from '../../documents/source-write';
import { MediaStore } from '../../import/media/media-store';
import { OriginalsStore } from '../../import/media/originals-store';
import { makeTestPptx } from '../../import/testing/make-pptx';
import { nativeSourceReader } from '../../import/testing/native-source-reader';
import { originalWorld } from '../../import/testing/original-fixture';
import { Revisions } from './revisions';
import { registerSlidesIpc } from './slides-ipc';
import { themeLook } from './themes';

/*
 * The main window changes how slides come in from what is stored of them (Slide changes): the file they came from is
 * not read again for it, an open editor's reading goes on, and what the editor has open is changed there alone.
 */
const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('../../ipc/handle', () => ({
  handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
    handlers.set(channel, fn);
  },
}));
beforeEach(() => handlers.clear());

const UNIVERSES: Transition = { kind: 'universes', durationMs: 2800 };
type Opened = Extract<EditSlidesResult, { ok: true }>;

function world(reader = vi.fn(nativeSourceReader)) {
  const w = originalWorld();
  const presentations = new PresentationRepo(w.db);
  const editorOpen = vi.fn((_page: unknown) => false);
  registerSlidesIpc({
    db: w.db,
    presentations,
    revisions: new Revisions(),
    settings: new SettingsRepo(w.db),
    fromOperator: () => true,
    mayPrepareSource: () => true,
    sourceReader: reader,
    sourceWrite: sourceWrite(w.db),
    lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
    changed: () => undefined,
    editorOpen,
  });
  const read = async (id: string, how?: unknown): Promise<Opened> => {
    const result = (await handlers.get(IPC.library.slidesForEdit)?.({}, id, how)) as EditSlidesResult;
    if (!result.ok) throw new Error(result.message);
    return result;
  };
  const save = async (id: string, doc: SentDoc, stamp: string) =>
    (await handlers.get(IPC.library.saveSlides)?.(
      {},
      id,
      structuredClone(doc),
      stamp,
      false,
    )) as SaveSlidesResult;
  return { w, presentations, reader, editorOpen, read, save };
}

/** Two slides of a PowerPoint file, played by their clips, as an import stores them. */
async function deck({ w, presentations }: ReturnType<typeof world>): Promise<string> {
  const file = join(w.root, 'Placeholder deck.pptx');
  writeFileSync(
    file,
    makeTestPptx(['one', 'two'].map((n) => ({ text: `Placeholder ${n}`, color: '204060' }))),
  );
  const room = { freeBytes: () => 1024 ** 4 };
  const originals = new OriginalsStore(w.db, w.mediaDir, room);
  const staged = await originals.stage(file, 'pptx');
  if (!staged.ok) throw new Error(staged.message);
  originals.register(staged.original);
  const { sha256 } = staged.original;
  const media = new MediaStore(w.db, { dir: w.mediaDir, ...room });
  const made = (name: string, kind: 'image' | 'video') =>
    media.addMissing(join(w.root, name), kind, { kind: 'drashti', path: file });
  return presentations.insert({
    libraryId: presentations.ensureLibrary('Placeholder decks'),
    name: 'Placeholder deck',
    width: 1280,
    height: 720,
    source: { kind: 'pictures', path: file, ref: null, importedAt: null },
    sourceHash: sha256,
    groups: [
      {
        name: '',
        slides: [0, 1].map((page) => {
          const lastId = made(`last ${String(page)}.png`, 'image');
          return {
            documentPage: { sha256, ext: 'pptx' as const, page },
            deck: {
              transition: { name: 'p:push', durationMs: 500 },
              steps: [
                { clipId: made(`step ${String(page)}.mp4`, 'video'), clipMs: 600, transitionMs: 400, lastId },
              ],
              media: [],
            },
            elements: [
              {
                id: randomUUID(),
                kind: 'image' as const,
                mediaId: lastId,
                fit: 'fit' as const,
                frame: { x: 0, y: 0, width: 1280, height: 720 },
              },
            ],
          };
        }),
      },
    ],
  });
}

it('a change for all of a PDF’s pages reads no page of it again, and sends none', async () => {
  const s = world();
  try {
    const { id } = await s.w.importPdf();
    const before = s.presentations.content(id);
    const now = await s.read(id, { stored: true });
    expect(s.reader).not.toHaveBeenCalled();
    const sent = onlyChanged(withChangeForAll(now.doc, UNIVERSES, false), now.doc);
    expect(sent.groups.flatMap((g) => g.slides).filter(isWhole)).toEqual([]);
    expect(await s.save(id, sent, now.stamp)).toMatchObject({ ok: true });
    const after = await s.read(id, { stored: true });
    expect(after.doc).toEqual({ ...now.doc, transition: UNIVERSES });
    expect(s.presentations.content(id)?.elements).toEqual(before?.elements);
    expect(s.reader).not.toHaveBeenCalled();
  } finally {
    s.w.clean();
  }
});

it('a change for all of a PowerPoint’s slides is kept on each, and the PowerPoint’s own comes back', async () => {
  const s = world();
  try {
    const id = await deck(s);
    const before = (await s.read(id, { stored: true })).doc;
    const change = async (to: Transition | null) => {
      const now = await s.read(id, { stored: true });
      const saved = await s.save(id, onlyChanged(withChangeForAll(now.doc, to, false), now.doc), now.stamp);
      expect(saved, JSON.stringify(saved)).toMatchObject({ ok: true });
      return (await s.read(id, { stored: true })).doc;
    };
    const changed = await change(UNIVERSES);
    const was = slidesOf(before);
    expect(slidesOf(changed)).toEqual(
      was.map((slide) => ({
        ...slide,
        deck: { ...slide.deck, drashti: { transition: UNIVERSES, mode: 'instead' } },
      })),
    );
    expect(await change(null)).toEqual(before);
    expect(s.reader).not.toHaveBeenCalled();
  } finally {
    s.w.clean();
  }
});

it('anything but the change on a page the file was not read for is refused, as before', async () => {
  const s = world();
  try {
    const id = await deck(s);
    const now = await s.read(id, { stored: true });
    const forged = (how: (doc: EditDoc) => void) => {
      const doc = structuredClone(now.doc);
      how(doc);
      return s.save(id, onlyChanged(doc, now.doc), now.stamp);
    };
    for (const how of [
      (doc: EditDoc) => slidesOf(doc)[0]?.elements.splice(0),
      (doc: EditDoc) => {
        const page = slidesOf(doc)[0]?.documentPage;
        if (page) page.page = 1;
      },
    ])
      expect(await forged(how)).toMatchObject({ ok: false });
    // Its clips are the file's: another's are never taken from here.
    const other = structuredClone(now.doc);
    const first = slidesOf(other)[0]?.deck;
    if (first) first.steps = [];
    await s.save(id, onlyChanged(other, now.doc), now.stamp);
    expect(slidesOf((await s.read(id, { stored: true })).doc).map((x) => x.deck)).toEqual(
      slidesOf(now.doc).map((x) => x.deck),
    );
  } finally {
    s.w.clean();
  }
});

it('does not say so of the slides of an editor that was closed, though another one is open and has not asked yet', async () => {
  const s = world();
  try {
    const id = await deck(s);
    const closed = { id: 7 };
    await handlers.get(IPC.library.slidesForEdit)?.({ sender: closed }, id, {
      requestId: randomUUID(),
      slideId: null,
    });
    s.editorOpen.mockReturnValue(true);
    expect((await s.read(id, { stored: true })).inEditor).toBe(true);
    s.editorOpen.mockImplementation((page) => page !== closed);
    expect((await s.read(id, { stored: true })).inEditor).toBeUndefined();
  } finally {
    s.w.clean();
  }
});

it('leaves the reading of an open editor going, and says when the editor has these slides', async () => {
  let go: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (go = resolve));
  const signals: (AbortSignal | undefined)[] = [];
  const s = world(
    vi.fn(async (request: Parameters<typeof nativeSourceReader>[0]) => {
      signals.push(request.signal);
      await held;
      return await nativeSourceReader(request);
    }),
  );
  try {
    const { id } = await s.w.importPdf();
    const other = await deck(s);
    s.editorOpen.mockReturnValue(true);
    expect((await s.read(id, { stored: true })).inEditor).toBeUndefined();
    const opening = s.read(id, { requestId: randomUUID(), slideId: null });
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    expect((await s.read(id, { stored: true })).inEditor).toBe(true);
    expect((await s.read(other, { stored: true })).inEditor).toBeUndefined();
    expect(signals[0]?.aborted ?? false).toBe(false);
    go();
    await opening;
    s.editorOpen.mockReturnValue(false);
    expect((await s.read(id, { stored: true })).inEditor).toBeUndefined();
  } finally {
    go();
    s.w.clean();
  }
});
