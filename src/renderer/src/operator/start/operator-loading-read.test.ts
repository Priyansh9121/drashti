import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PresentationSummary } from '../../../../shared/library/library';
import { loadLibrary, loadMedia, useLibrary, useMedia } from '../../library/list/library-store';

const row: PresentationSummary = {
  id: 'readiness-presentation',
  name: 'Readiness',
  libraryName: 'Default',
  slideCount: 0,
  width: 1920,
  height: 1080,
  kirtanTracks: null,
  kirtan: null,
};
beforeEach(() => {
  useLibrary.setState({
    presentations: [],
    selectedId: null,
    marked: [],
    anchorId: null,
    doc: null,
    nothingChosen: false,
    initialReadSettled: false,
  });
  useMedia.setState({ media: [], loaded: false, marked: [], initialReadSettled: false });
});
afterEach(() => vi.unstubAllGlobals());
it('hands the Library rows off when their real read finishes, independently of the selected document', async () => {
  let finishList!: (rows: PresentationSummary[]) => void;
  let finishDoc!: (value: null) => void;
  vi.stubGlobal('window', {
    drashti: {
      library: {
        listPresentations: () =>
          new Promise<PresentationSummary[]>((resolve) => {
            finishList = resolve;
          }),
        getPresentation: () =>
          new Promise<null>((resolve) => {
            finishDoc = resolve;
          }),
      },
    },
  });
  const reading = loadLibrary();
  expect(useLibrary.getState().initialReadSettled).toBe(false);
  finishList([row]);
  await Promise.resolve();
  expect(useLibrary.getState().presentations).toEqual([row]);
  expect(useLibrary.getState().initialReadSettled).toBe(true);
  expect(useLibrary.getState().doc).toBeNull();
  finishDoc(null);
  await reading;
});
it('ends Library and media skeleton readiness on an actual read error without claiming an empty successful read', async () => {
  vi.stubGlobal('window', {
    drashti: {
      library: {
        listPresentations: () => Promise.reject(new Error('list failed')),
        listMedia: () => Promise.reject(new Error('media failed')),
      },
    },
  });
  await expect(loadLibrary()).rejects.toThrow('list failed');
  expect(useLibrary.getState().initialReadSettled).toBe(true);
  await expect(loadMedia()).rejects.toThrow('media failed');
  expect(useMedia.getState().initialReadSettled).toBe(true);
  expect(useMedia.getState().loaded).toBe(false);
});
