import { create } from 'zustand';

/** The tools' whole panel stands open beside their column (ToolPanel.tsx). Never remembered: it folds after each use. */
export const useToolPanel = create<{ readonly open: boolean }>(() => ({ open: false }));

export function toggleToolPanel(): void {
  useToolPanel.setState(({ open }) => ({ open: !open }));
}
export function foldToolPanel(): void {
  useToolPanel.setState({ open: false });
}
