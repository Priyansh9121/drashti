import type { AudioDevice } from './audio';

/**
 * The system's own choice listed once more: "Default - …", and on Windows also "Communications - …" (its choice for
 * calls). Each is a device already in the list under its own name.
 */
export const isSystemCopy = (id: string): boolean => id === 'default' || id === 'communications';

/** The outputs to choose from: no device twice, but one chosen before is still shown. */
export const outputsToChoose = (devices: readonly AudioDevice[], chosen: AudioDevice | null): AudioDevice[] =>
  devices.filter((d) => !isSystemCopy(d.id) || d.id === chosen?.id);
