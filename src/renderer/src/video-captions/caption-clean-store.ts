import { create } from 'zustand';
export const useCaptionClean = create<{ open: boolean }>(() => ({ open: false }));
export const openCaptionClean = () => useCaptionClean.setState({ open: true });
