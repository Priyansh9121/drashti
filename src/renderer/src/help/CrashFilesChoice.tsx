import { formatBytes } from '../../../shared/format';
import { Checkbox } from '../ui/Toggle';

/** The crash files kept on this computer, as Report a Problem found them when it opened. */
export interface KeptCrashFiles {
  count: number;
  bytes: number;
}

/** Report a Problem's choice to send the crash files kept on this computer; nothing when none are kept. */
export function CrashFilesChoice({
  crash,
  checked,
  onChange,
}: {
  crash: KeptCrashFiles | null | undefined;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  if (!crash) return null;
  return (
    <Checkbox
      label={`Crash files: ${String(crash.count)} (${formatBytes(crash.bytes)}). Each holds what a part of Drashti had in memory when it crashed, which can include words from slides.`}
      checked={checked}
      onChange={(e) => {
        onChange(e.target.checked);
      }}
    />
  );
}
