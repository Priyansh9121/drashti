import { formatBytes } from '../../../shared/words/format';
import { Checkbox } from '../ui/buttons/Toggle';

/** The crash files kept on this computer, as Report a Problem found them when it opened. */
export interface KeptCrashFiles {
  count: number;
  bytes: number;
}

/**
 * What a crash file can hold, and whom to send it to: the owner's words, byte for byte (sec27c SHOULD-5b,
 * q:2601, his "Proposed notice"), in place of "Each holds what a part of Drashti had in memory when it
 * crashed".
 */
const CRASH_FILE_NOTICE =
  'A crash file can hold anything Drashti had open, such as slide words, stream keys or Wi-Fi details. Only include it for someone you trust.';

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
      label={`Crash files: ${String(crash.count)} (${formatBytes(crash.bytes)}). ${CRASH_FILE_NOTICE}`}
      checked={checked}
      onChange={(e) => {
        onChange(e.target.checked);
      }}
    />
  );
}
