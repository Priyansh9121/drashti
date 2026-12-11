import { create } from 'zustand';

/* Help › About Drashti (alpha.28, ui29 P13), in either mode: open or not. */
export const useAbout = create<{ open: boolean }>(() => ({ open: false }));

export function showAbout(): void {
  useAbout.setState({ open: true });
}

export function closeAbout(): void {
  useAbout.setState({ open: false });
}
