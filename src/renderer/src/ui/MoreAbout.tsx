import type { ReactNode } from 'react';
import { GlideDetails30 } from './GlideDetails30';
import { ChevronRight } from './icons';

/*
 * What is worth knowing but not needed to go on: one line, shut until it is asked for (alpha.31; the owner's pictures:
 * "Progressive disclosure", "Readable line length"). What must be known stands above it, in a sentence.
 */
export function MoreAbout({ label = 'How it works', children }: { label?: string; children: ReactNode }) {
  return (
    <GlideDetails30 className="text-sm">
      <summary className="group/more flex min-h-8 w-max cursor-pointer items-center gap-1 rounded-md pr-2 font-medium text-fg">
        <ChevronRight
          size={16}
          aria-hidden="true"
          data-fold-chevron=""
          data-turning=""
          className="shrink-0 group-aria-expanded/more:rotate-90"
        />
        {label}
      </summary>
      <div className="space-y-2 pt-1 pb-2 pl-5 text-muted">{children}</div>
    </GlideDetails30>
  );
}
