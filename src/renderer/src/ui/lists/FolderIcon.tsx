import './folder-icon.css';

/**
 * A folder in a list. With something held over it (`over`) its front leans open and the paper stands up out of it; let go
 * of there (`took`), the paper goes in and the front closes. Its lines are Lucide's own folder's (ui/drawing/icons.ts).
 */
export function FolderIcon({ over, took }: { over: boolean; took: boolean }) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      aria-hidden="true"
      data-folder={over ? 'over' : took ? 'took' : ''}
    >
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
      <path data-paper="" d="M7 5h10v13H7ZM10 9h4M10 12h4" />
      <path data-front="" d="M2 10h20v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" />
    </svg>
  );
}
