import type { Piece30 } from './authored-geometry-30';

const number = (css: string, property: string) =>
  Number(new RegExp(`(?:^|;)\\s*${property}:([-\\d.]+)cqw`).exec(css)?.[1] ?? 0);

const isRound = (css: string) => {
  const width = number(css, 'width');
  return width > 0 && Math.abs(width - number(css, 'height')) < 0.01 && /border-radius:\s*50%/.test(css);
};

/** One horizontal geometry rule: widen plates and move their attachments, without stretching type or round seals. */
export function plateGrowthBounds30(pieces: readonly Piece30[]) {
  const boxes = pieces
    .filter((piece) => !piece.fit)
    .map((piece) => ({ left: number(piece.r, 'left'), width: number(piece.r, 'width') }))
    .filter((box) => box.width > 0 && box.width < 95);
  const left = Math.min(5, ...boxes.map((box) => box.left));
  const right = Math.max(left + 1, ...boxes.map((box) => box.left + box.width));
  return { left, max: Math.max(1, (95 - left) / (right - left)) };
}

export function growAuthoredPlates30(pieces: Piece30[], scale: number): Piece30[] {
  if (!(scale > 1)) return pieces;
  const { left: anchor, max } = plateGrowthBounds30(pieces);
  const factor = Math.min(scale, max);
  const css = (value: string, outer = false, round = isRound(value)) => {
    const width = number(value, 'width');
    const side = /rotateY\((?:-?90)deg\)/.test(value);
    return value
      .replace(
        /(^|;)\s*(left|right|width):([-\d.]+)cqw/g,
        (all: string, before: string, property: string, raw: string) => {
          const n = Number(raw);
          if (property === 'width' && (round || side || n >= 95)) return all;
          const next =
            outer && property === 'left'
              ? anchor + (n - anchor) * factor
              : side && property === 'left'
                ? n * factor + (width * (factor - 1)) / 2
                : n * factor;
          return `${before}${property}:${next}cqw`;
        },
      )
      .replace(/translateX\(([-\d.]+)cqw\)/g, (_, raw: string) => `translateX(${Number(raw) * factor}cqw)`)
      .replace(/translate3d\(([-\d.]+)cqw,/g, (_, raw: string) => `translate3d(${Number(raw) * factor}cqw,`)
      .replace(
        /(padding-(?:left|right):)([-\d.]+)cqw/g,
        (_, prefix: string, raw: string) => `${prefix}${Number(raw) * factor}cqw`,
      )
      .replace(/padding:([^;]+);/g, (_, raw: string) => {
        const parts = raw.trim().split(/\s+/);
        if (parts.length !== 2 && parts.length !== 4) return `padding:${raw};`;
        return `padding:${parts
          .map((part, i) => (i % 2 && part.endsWith('cqw') ? `${parseFloat(part) * factor}cqw` : part))
          .join(' ')};`;
      })
      .replace(/translateZ\(([-\d.]+)cqw\)/g, (all: string, raw: string) =>
        side ? `translateZ(${Number(raw) * factor}cqw)` : all,
      );
  };
  const markup = (value: string) =>
    value.replace(/style="([^"]*)"/g, (_, style: string) => `style="${css(style)}"`);
  return pieces.map((piece) =>
    piece.fit
      ? piece
      : {
          ...piece,
          // A round seal keeps its own frame too, or it would turn about a point beside its middle.
          r: css(
            piece.r,
            true,
            isRound(piece.r) || (piece.faces.length > 0 && piece.faces.every((face) => isRound(face.f))),
          ),
          faces: piece.faces.map((face) => ({
            ...face,
            f: css(face.f),
            i: css(face.i),
            i2: css(face.i2),
            t: markup(face.t),
            t2: markup(face.t2),
            words: face.words.map((word) => ({ ...word, s: css(word.s), t: markup(word.t) })),
          })),
        },
  );
}
