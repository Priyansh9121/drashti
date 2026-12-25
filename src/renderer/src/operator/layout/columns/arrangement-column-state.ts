import type { ArrangementColumnSizes, ArrangementResizableColumn } from './arrangement-columns';

export interface ArrangementColumnState {
  readonly columnSizes: ArrangementColumnSizes;
  readonly onColumnResize: (column: ArrangementResizableColumn, width: number | null) => void;
}

const isWidth = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isWidthOrDefault = (value: unknown): value is number | null => value === null || isWidth(value);

/** Adapter for the existing local UI geometry keys; unrelated to appearance/arrangement persistence. */
export function useArrangementColumnState(): ArrangementColumnState {
  // A missing/invalid left width remains unstored; only a numeric user change writes its existing key.
  const [list, setList] = usePersistentState<number | null>('layout.left', null, isWidth);
  const [live, setLive] = usePersistentState<number | null>('layout.right', null, isWidthOrDefault);
  const onColumnResize = useCallback<ArrangementColumnState['onColumnResize']>(
    (column, width) => {
      if (!isWidthOrDefault(width)) return;
      if (column === 'list') {
        if (width !== null) setList(width);
      } else setLive(width);
    },
    [setList, setLive],
  );
  return { columnSizes: { list, live }, onColumnResize };
}
import { useCallback } from 'react';
import { usePersistentState } from '../../../ui/panels/persist';
