import { ChevronRight, type Icon } from '../drawing/icons';

/**
 * A tool whose panel only opens its window (Video inputs, QR code, MIDI, OSC; ui29 audit TL7): one launcher card, the
 * whole of it the button, so one press reaches the window. Its icon in a tile, its name (the button's name, as the
 * button's words were), the line saying what the tool does (its description, as before) and a chevron. Its test ids
 * stay. It answers the pointer as a tool's row does (tools/layout-tools.css), and a press as a button's.
 */
export function ToolLine({
  testId,
  line,
  label,
  icon: IconShape,
  open,
  warm = false,
}: {
  testId: string;
  line: string;
  label: string;
  icon: Icon;
  open: () => void;
  /** Native paint only beneath the inert startup cover: no button, identifiers or event handler. */
  warm?: boolean;
}) {
  const lineId = warm ? undefined : `${testId}-line`;
  const Host = warm ? 'span' : 'button';
  return (
    <Host
      type={warm ? undefined : 'button'}
      data-testid={warm ? undefined : testId}
      data-tool-launcher=""
      data-help-text-link30=""
      // A secondary button's answers to the pointer and a press (P0's, by data-variant; ui/movement/motion.css).
      data-variant="secondary"
      aria-label={label}
      aria-describedby={lineId}
      onClick={warm ? undefined : open}
      className="flex w-full min-w-0 items-center gap-3 rounded-md border border-field bg-panel-2 px-3 py-2 text-left transition-[background-color,border-color,color,box-shadow]"
    >
      <span
        aria-hidden="true"
        data-tool-tile=""
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-panel-3 text-heading"
      >
        <IconShape size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-fg">
          <span data-help-link-words30="">{label}</span>
        </span>
        <span id={lineId} data-testid={lineId} className="block text-xs text-muted">
          {line}
        </span>
      </span>
      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
    </Host>
  );
}
