import type { ReactNode } from 'react';
import { cx } from '../drawing/cx';
import { DROP_AREA } from './drop-area';
import './drop-cover.css';
import type { FilesOver, SheetKind } from './files-over';
import type { Icon } from '../drawing/icons';
import { FileText, Film, Image, Music, Presentation } from '../drawing/icons';

const ICONS: Record<SheetKind, Icon> = {
  PDF: FileText,
  Picture: Image,
  Video: Film,
  Song: Music,
  Slides: Presentation,
  File: FileText,
};

/**
 * What lies over an area while files are held over it (ui/lists/files-over.ts): the side they came from lights where they came
 * in, their kinds stand up as a small fan of papers that leans after the hand, and the words say what letting go does.
 * Let go of, the papers go in.
 */
export function DropCover({
  over,
  children,
  className,
  'data-testid': testId,
}: {
  over: FilesOver | null;
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
}) {
  if (!over) return null;
  return (
    <div
      data-testid={testId}
      data-drop-cover={over.still ? 'still' : over.taken ? 'taken' : 'over'}
      className={cx('text-center text-sm font-medium text-fg', DROP_AREA, className)}
    >
      <span
        aria-hidden="true"
        data-drop-light={over.side}
        style={{
          transformOrigin:
            over.side === 'left' || over.side === 'right'
              ? `50% ${percent(over.along)}`
              : `${percent(over.along)} 50%`,
        }}
      />
      <span aria-hidden="true" data-drop-fan={over.sheets.length}>
        {over.sheets.map((kind, i) => {
          const Kind = ICONS[kind];
          return (
            <span key={i} data-sheet={kind}>
              <svg viewBox="0 0 44 56">
                <path d="M4.5.5H31L43.5 13v38.5a4 4 0 0 1-4 4h-35a4 4 0 0 1-4-4v-47a4 4 0 0 1 4-4Z" />
                <path d="M31 .5V9a4 4 0 0 0 4 4h8.5Z" />
              </svg>
              <Kind size={18} />
            </span>
          );
        })}
      </span>
      <span>{children}</span>
    </div>
  );
}
const percent = (part: number) => `${String(Math.round(part * 100))}%`;
