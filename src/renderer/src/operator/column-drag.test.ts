import { describe, expect, it, vi } from 'vitest';
import { columnDrag, dragColumn, hearColumnDrag } from './column-drag';

describe('a column’s width while its divider is dragged', () => {
  it('is told to the grid at each move, and is over once let go', () => {
    const changed = vi.fn();
    const keep = vi.fn();
    const leave = hearColumnDrag(changed);
    dragColumn({ column: 'list', width: 300, keep });
    expect(columnDrag()?.width).toBe(300);
    dragColumn({ column: 'list', width: 310, keep });
    dragColumn(null);
    dragColumn(null);
    expect(columnDrag()).toBeNull();
    expect(changed).toHaveBeenCalledTimes(3);
    leave();
    expect(keep).not.toHaveBeenCalled();
  });

  it('is kept when the columns go from under the hand', () => {
    const keep = vi.fn();
    const leave = hearColumnDrag(() => undefined);
    dragColumn({ column: 'live', width: 420, keep });
    leave();
    expect(keep).toHaveBeenCalledTimes(1);
    expect(columnDrag()).toBeNull();
  });
});
