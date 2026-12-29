import type { PlaybackMarker } from '../../../shared/markers';
import { markerTime } from '../../../shared/markers';
import { Button, IconButton } from '../ui/buttons/Button';
import { Bookmark, X } from '../ui/drawing/icons';
import { Field, TextInput } from '../ui/panels/Field';

/** A file's named markers: gone to, taken away, or added at the time shown. */
export function MarkerList({
  markers,
  name,
  onName,
  onChange,
  onShow,
  now,
}: {
  markers: readonly PlaybackMarker[];
  /** The new marker's name as typed so far. */
  name: string;
  onName: (name: string) => void;
  onChange: (markers: PlaybackMarker[]) => void;
  onShow: (ms: number) => void;
  /** The time the preview shows. */
  now: () => number;
}) {
  return (
    <section className="space-y-2" aria-label="Markers">
      <ul className="space-y-1" data-testid="markers-list">
        {[...markers]
          .sort((a, b) => a.atMs - b.atMs)
          .map((m) => (
            <li
              key={m.id}
              className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-sm"
            >
              <Bookmark size={14} aria-hidden="true" className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              <button
                type="button"
                className="tabular-nums text-muted underline"
                aria-label={`Show ${m.name} in the preview`}
                onClick={() => onShow(m.atMs)}
              >
                {markerTime(m.atMs)}
              </button>
              <IconButton
                icon={X}
                label={`Remove ${m.name}`}
                size="sm"
                onClick={() => onChange(markers.filter((x) => x.id !== m.id))}
              />
            </li>
          ))}
      </ul>
      <div className="flex items-end gap-2">
        <Field label="New marker’s name" className="flex-1">
          <TextInput
            data-testid="marker-name"
            value={name}
            maxLength={60}
            placeholder="Chorus"
            onChange={(e) => onName(e.target.value)}
          />
        </Field>
        <Button
          type="button"
          data-testid="marker-add"
          disabled={name.trim() === '' || markers.length >= 50}
          onClick={() => {
            onChange([...markers, { id: crypto.randomUUID(), name: name.trim(), atMs: now() }]);
            onName('');
          }}
        >
          Add at the time shown
        </Button>
      </div>
    </section>
  );
}
