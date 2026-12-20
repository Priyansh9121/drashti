import { BIG_MOMENTS_30, isBigMoment30 } from '../../../shared/big-moments30';
import { TRANSITION_KINDS, TRANSITION_NAMES } from '../../../shared/model';
/** The same stored choices in every existing picker, with the owner's deliberate large changes together. */
export function TransitionOptions30({ repeat = false }: { repeat?: boolean }) {
  const kinds = repeat
    ? ['dissolve' as const, ...TRANSITION_KINDS.filter((kind) => kind !== 'dissolve')]
    : TRANSITION_KINDS.filter((kind) => kind !== 'cut');
  return (
    <>
      {kinds
        .filter((kind) => !isBigMoment30(kind))
        .map((kind) => (
          <option key={kind} value={kind}>
            {TRANSITION_NAMES[kind]}
          </option>
        ))}
      <optgroup label="Big moments">
        {BIG_MOMENTS_30.map((item) => (
          <option key={item.kind} value={item.kind}>
            {item.name}
          </option>
        ))}
      </optgroup>
    </>
  );
}
