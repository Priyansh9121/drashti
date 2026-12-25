import type { ReactElement, ReactNode } from 'react';
import type {
  SceneWords29,
  TemplateInput29,
} from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import type { TemplateReadingLayout29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-reading';
import type { Size } from '../../../../../shared/screens/scaling';
import {
  templateBandAlpha29,
  templateBandFill29,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { detectLang } from '../../../../../shared/words/text-runs';
import { fontFamilyFor } from '../../letters/fonts';
import { OWN_DIRECTION, textLang } from '../../letters/lang';

export interface TemplateReadingPlaneProps29 {
  layout: TemplateReadingLayout29;
  look: TemplateInput29['look'];
  originalLook: TemplateInput29['look'];
  canvas: Size;
  reference: Size;
  userLogo?: ReactNode;
}
/** Native HTML words and opaque floors. SVG/GPU ornament pixels stay in the lower paint plane. */
export function TemplateReadingPlane29({
  layout,
  look,
  originalLook,
  canvas,
  reference,
  userLogo,
}: TemplateReadingPlaneProps29): ReactElement | null {
  if (
    ![canvas.width, canvas.height, reference.width, reference.height, look.size, originalLook.size].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  )
    return null;
  const sx = canvas.width / reference.width,
    sy = canvas.height / reference.height;
  const shift = (-(look.bottom - originalLook.bottom) * canvas.height) / 100;
  const first = layout.words[0];
  const logoSize = userLogo && first ? Math.min(first.source.height, first.source.width / 3) * sy : 0;
  const logoGap = logoSize ? (first ? first.source.fontSize * 0.45 * sy : 0) : 0;
  const pixel = (value: number) => Math.round(value);
  const ink = (words: SceneWords29) => (look.text === originalLook.text ? words.fill : look.text);
  return (
    <>
      {layout.grounds.map(({ source, follows }) => {
        const colour = look.band === originalLook.band ? source.fill : look.band;
        // How solid the band is (the Studio's slider), never under the floor its words read at over anything.
        const solid = templateBandAlpha29(
          look.bandOpacity,
          layout.words.filter((word) => word.source.ground === source.id).map((word) => ink(word.source)),
          colour,
        );
        return (
          <div
            key={source.id}
            aria-hidden="true"
            data-lt29-target={source.id}
            data-lt29-role="ground"
            data-lt29-follows={follows ?? undefined}
            data-lt29-solid={solid < 1 ? String(solid) : undefined}
            style={{
              position: 'absolute',
              left: pixel(source.x * sx),
              top: pixel(source.y * sy + shift),
              width: pixel(source.width * sx),
              height: pixel(source.height * sy),
              borderRadius: pixel((source.radius ?? 0) * sy),
              background: templateBandFill29(colour, solid),
              opacity: source.opacity,
              zIndex: 2,
              pointerEvents: 'none',
            }}
          />
        );
      })}
      {layout.words.map(({ source, text, follows }) => {
        const leading = source.id === first?.source.id ? logoSize + logoGap : 0;
        const font = look.font === originalLook.font ? source.font : look.font;
        const weight = look.weight === originalLook.weight ? source.weight : look.weight;
        const size = (look.size / originalLook.size) * sy;
        const align = look.align === originalLook.align ? source.align : look.align;
        return (
          <div
            key={source.id}
            data-lt29-target={source.id}
            data-lt29-role="words"
            data-lt-line=""
            data-lt29-ground={source.ground}
            data-lt29-follows={follows ?? undefined}
            lang={textLang(text)}
            style={{
              ...OWN_DIRECTION,
              position: 'absolute',
              left: pixel(source.x * sx + leading),
              top: pixel(source.y * sy + shift),
              width: pixel(Math.max(1, source.width * sx - leading)),
              minHeight: pixel(source.height * sy),
              fontFamily: fontFamilyFor(font, detectLang(text)),
              fontWeight: weight,
              fontSize: source.fontSize * size,
              lineHeight: `${String(source.lineHeight * size)}px`,
              color: ink(source),
              textAlign: align === 'centre' ? 'center' : align,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              zIndex: 3,
              pointerEvents: 'none',
            }}
          >
            {text}
          </div>
        );
      })}
      {userLogo && first && (
        <div
          aria-hidden="true"
          data-lt29-target="native-user-logo"
          data-lt29-role="logo"
          data-lt-logo=""
          data-lt29-ground={first.source.ground}
          data-lt29-follows={first.source.id}
          style={{
            position: 'absolute',
            left: pixel(first.source.x * sx),
            top: pixel(first.source.y * sy + shift),
            width: pixel(logoSize),
            height: pixel(logoSize),
            zIndex: 4,
            pointerEvents: 'none',
          }}
        >
          {userLogo}
        </div>
      )}
    </>
  );
}
