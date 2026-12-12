import type { Layout } from '../../../shared/appearance/appearances';

/**
 * Decoration only (alpha.28 UI pass): a fixed miniature of a Layout, a bar and three columns drawn in that Layout's
 * corners, ground and lines (styles/layouts.css, [data-layout-preview]). Still: it never moves, whatever the motion.
 */
export function LayoutPreview({ layout }: { layout: Layout }) {
  return (
    <span aria-hidden="true" data-layout-preview={layout}>
      <span data-layout-preview-bar="" />
      <span data-layout-preview-columns="">
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}
