import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportOpened } from '../../../shared/help/report';
import { closeReport, draftOf, showReport, useReport } from './report-store';

/*
 * alpha.31: Report a Problem opens without waiting for the small copy of the window's picture; its place is kept, and
 * it comes into it. Placeholder data.
 */

const opened = (): ReportOpened => ({
  ok: true,
  gmail: 'placeholder@example.com',
  owner: false,
  computer: 'Placeholder computer',
  crash: null,
  logDays: [],
  picture: { width: 1440, height: 831 },
  via: null,
  waiting: 0,
  sentToday: 0,
  full: false,
});

/** The bridge, with each asked-for small copy answered by hand. */
function bridge() {
  const pictures: ((thumb: string | null) => void)[] = [];
  vi.stubGlobal('window', {
    drashti: {
      report: {
        open: () => Promise.resolve(opened()),
        close: () => Promise.resolve(true),
        picture: () => new Promise<string | null>((answer) => pictures.push(answer)),
      },
      manual: { read: () => Promise.resolve({ ok: false, message: 'Placeholder' }) },
    },
  });
  return pictures;
}

afterEach(() => {
  closeReport();
  vi.unstubAllGlobals();
});

describe('Report a Problem’s picture comes after the dialog', () => {
  it('opens with its place kept, asks once, and puts the picture there', async () => {
    const pictures = bridge();
    const shown = showReport();
    await vi.waitFor(() => {
      expect(pictures).toHaveLength(1);
    });
    expect(useReport.getState()).toMatchObject({ open: true, thumb: null });
    expect(useReport.getState().opened?.picture).toEqual({ width: 1440, height: 831 });
    pictures[0]?.('data:placeholder');
    await shown;
    expect(useReport.getState().thumb).toBe('data:placeholder');
  });

  it('leaves out a picture that was asked for before the dialog was closed and opened again', async () => {
    const pictures = bridge();
    const first = showReport();
    await vi.waitFor(() => {
      expect(pictures).toHaveLength(1);
    });
    closeReport();
    const second = showReport();
    await vi.waitFor(() => {
      expect(pictures).toHaveLength(2);
    });
    pictures[0]?.('data:first');
    await first;
    expect(useReport.getState().thumb).toBeNull();
    pictures[1]?.('data:second');
    await second;
    expect(useReport.getState().thumb).toBe('data:second');
  });

  it('takes the place and its tick away when the picture could not be made', async () => {
    const pictures = bridge();
    const shown = showReport();
    await vi.waitFor(() => {
      expect(pictures).toHaveLength(1);
    });
    useReport.setState({ picture: true });
    pictures[0]?.(null);
    await shown;
    expect(useReport.getState().opened?.picture).toBeNull();
    expect(draftOf(useReport.getState()).picture).toBe(false);
  });
});
