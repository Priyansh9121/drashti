import { beforeEach, expect, it, vi } from 'vitest';
import { useAppearance } from '../../appearance/appearance-store';
import { useBackups } from '../../backups/backups-store';
import { useCalendar } from '../../calendar/calendar-store';
import { useImports } from '../../library/import/import-store';
import { useCombines, useCombineVideos } from '../../library/videos/combine-videos';
import { useWords } from '../../library/words/words-store';
import { useNetwork } from '../../network/network-store';
import { usePipLayouts } from '../../pip-layouts/pip-layouts-store';
import { useSetup } from '../../setup/setup-store';
import { useStageLayouts } from '../../stage/stage-layouts-store';
import { useStream } from '../../stream/stream-store';
import { closeProDialogs } from './pro-dialogs';

const setSeen = vi.fn(() => Promise.resolve());
beforeEach(() => {
  setSeen.mockClear();
  vi.stubGlobal('window', {
    drashti: { setup: { setSeen }, calendar: { onChanged: vi.fn(), view: () => Promise.resolve(null) } },
  });
});

it('closes the windows only Pro Mode has as Simple Mode comes, so that none is back by itself on the return', () => {
  useAppearance.setState({ open: true });
  useSetup.setState({ open: true, step: 2 });
  useStream.setState({ panelOpen: true, settingsOpen: true });
  useNetwork.setState({ open: true });
  useBackups.setState({ open: true });
  useCalendar.setState({ open: true });
  useWords.setState({ open: true });
  useStageLayouts.setState({ open: true });
  usePipLayouts.setState({ open: true });
  useImports.setState({ confirmRemove: { ids: ['a'] } as never });
  closeProDialogs();
  const open = [useAppearance, useSetup, useNetwork, useBackups, useCalendar, useWords, useStageLayouts]
    .map((store) => (store.getState() as { open: boolean }).open)
    .concat(usePipLayouts.getState().open);
  expect(open).toEqual(Array(8).fill(false));
  expect(useStream.getState()).toMatchObject({ panelOpen: false, settingsOpen: false });
  expect(useImports.getState().confirmRemove).toBeNull();
  // As its own close does: it is not asked again at the next start.
  expect(setSeen).toHaveBeenCalledOnce();
});

it('leaves what is typed or drawn and not saved, with its window', () => {
  useWords.setState({ open: true, text: 'Placeholder line' });
  useStageLayouts.setState({ open: true, editing: { name: 'Placeholder' } as never, saved: null });
  usePipLayouts.setState({ open: true, editing: { name: 'Placeholder' } as never, saved: null });
  closeProDialogs();
  expect(useWords.getState()).toMatchObject({ open: true, text: 'Placeholder line' });
  expect(useStageLayouts.getState()).toMatchObject({ open: true, editing: { name: 'Placeholder' } });
  expect(usePipLayouts.getState()).toMatchObject({ open: true, editing: { name: 'Placeholder' } });
});

it('does no more where none is open: the first start’s setup stays unseen, and no combine counts as told', () => {
  useCombineVideos.setState({ videos: null });
  useCombines.setState({ jobs: [{ id: 'one', state: 'done' }] as never, seen: new Set() });
  useSetup.setState({ open: false });
  closeProDialogs();
  expect(setSeen).not.toHaveBeenCalled();
  expect(useCombines.getState().seen.size).toBe(0);
});

it('is what leaving Pro Mode does', () => {
  const app = Object.values(
    import.meta.glob<string>('../App.tsx', { query: '?raw', import: 'default', eager: true }),
  )[0];
  expect(app).toMatch(/closeWelcome\(\);[^}]*cancelAsk\(\);\s*closeProDialogs\(\);\s*\},/u);
});
