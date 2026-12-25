import type { FitBox } from '../../letters/shrink-to-fit';
export interface NativeWordMeasure29 {
  readonly id: string;
  readonly heightLimit: number;
  readonly sourceHeightScale: number;
  readonly sourceFontSize: number;
  readonly sourceLineHeight: number;
  readonly style: Pick<CSSStyleDeclaration, 'fontSize' | 'lineHeight'>;
  width(): number;
  scrollWidth(): number;
  scrollHeight(): number;
  connected(): boolean;
}
/** queueFit consumes these same native measures; never estimate a glyph's width or measure on a paint tick. */
export function nativeTemplateFitBox29(
  word: NativeWordMeasure29,
  settled: (id: string, height: number, over: boolean) => void,
): FitBox | null {
  if (
    ![word.heightLimit, word.sourceHeightScale, word.sourceFontSize, word.sourceLineHeight].every(
      (n) => Number.isFinite(n) && n > 0,
    ) ||
    !word.id
  )
    return null;
  return {
    on: true,
    write(fit) {
      if (!word.connected()) return;
      const scale = fit ?? 1;
      word.style.fontSize = `${String(word.sourceFontSize * scale)}px`;
      word.style.lineHeight = `${String(word.sourceLineHeight * scale)}px`;
    },
    over() {
      return (
        word.connected() && (word.scrollWidth() > word.width() || word.scrollHeight() > word.heightLimit)
      );
    },
    settle(_fit, over) {
      if (!word.connected()) return;
      const height = word.scrollHeight() / word.sourceHeightScale;
      if (Number.isFinite(height) && height >= 0) settled(word.id, height, over);
    },
  };
}
