import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import { MediaPicker } from './MediaPicker';

const library = vi.hoisted(() => ({ media: [] as unknown[], loaded: true, initialReadSettled: true }));
vi.mock('../../library/list/library-store', () => ({
  loadMedia: () => Promise.resolve(),
  useMedia: (pick: (of: typeof library) => unknown) => pick(library),
}));
vi.mock('../../ui/dialogs/Dialog', () => ({ Dialog: ({ children }: { children: ReactNode }) => children }));

const many = (kind: MediaSummary['kind']) =>
  Array.from({ length: 300 }, (_, n) => ({
    id: `m${String(n)}`,
    kind,
    name: `Placeholder ${String(n)}`,
    missing: n === 0,
    unplayable: false,
  }));
const count = (page: string, of: string) => page.split(of).length - 1;
const drawn = () =>
  renderToStaticMarkup(<MediaPicker title="Placeholder" onChoose={vi.fn()} onClose={vi.fn()} />);

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { dataset: {} }, body: {}, hidden: false });
});
afterEach(() => vi.unstubAllGlobals());

it('opens with every picture’s place, name and button, and asks for no picture that is not near', () => {
  library.media = many('image');
  const page = drawn();
  expect(count(page, 'data-testid="media-choice"')).toBe(300);
  expect(page).toContain('aria-label="Picture: Placeholder 299"');
  expect(count(page, 'disabled=""')).toBe(1);
  expect(count(page, '<img')).toBe(0);
  // Four parts each until its picture is near: its place, its button, the picture's box and its name. With 700 in Media
  // the window stands still as long as there are parts to style.
  const last = page.slice(page.lastIndexOf('<li>'));
  expect(last.slice(0, last.indexOf('</li>')).match(/<[a-z]/gu)).toHaveLength(4);
  // One place for the list itself while it is read, and none for each picture.
  expect(count(page, 'data-operator-skeleton30')).toBe(1);
});

it('with nothing in Media says where to bring some in, with the button for it where its window can', () => {
  library.media = [];
  const here = renderToStaticMarkup(
    <MediaPicker
      title="Placeholder"
      picturesOnly
      importButton="Import files…"
      onChoose={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  expect(here).toContain('No pictures in Media yet');
  expect(here).toContain('Import files…');
  // The slide editor's window cannot import: it says which one can.
  const page = drawn();
  expect(page).toContain('No pictures or videos in Media yet');
  expect(page).toContain('Import some in Drashti’s main window, under Library. Then choose one here.');
  expect(page).not.toMatch(/drag/iu);
});
