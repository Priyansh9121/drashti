import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

/** The three colour programs seen cold in the first-live Mac trace. No theme calculation or animation. */
export const LIVE_WARM_GRADIENTS = {
  surface: 'linear-gradient(110deg, transparent, #304960 38%, #102130 62%, transparent)',
  primary: 'linear-gradient(180deg in oklab, #d8edf6, #7ca8cf 55%, #284a70)',
  header:
    'linear-gradient(90deg, #102130 0%, #29495c 16.667%, #102130 33.333%, #29495c 50%, #102130 66.667%, #29495c 83.333%, #102130 100%)',
} as const;

/** Native window pixels, rather than the LIVE paper's scaled opacity-group target. */
export function nativeWarmPlacement(
  bounds: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
  pixelRatio: number,
): CSSProperties | null {
  if (bounds.width <= 0 || bounds.height <= 0 || width <= 0 || height <= 0 || pixelRatio <= 0) return null;
  const x = bounds.width / width;
  const y = bounds.height / height;
  return {
    left: (Math.round(bounds.left * pixelRatio) / pixelRatio - bounds.left) / x,
    top: (Math.round(bounds.top * pixelRatio) / pixelRatio - bounds.top) / y,
    transform: `scale(${String(1 / x)}, ${String(1 / y)})`,
    transformOrigin: '0 0',
  };
}

const BOX: CSSProperties = { position: 'absolute', width: 18, height: 14 };

/** A path in the same tile asks for the multisampled version as the operator's icons do. */
function Path() {
  return (
    <svg width="18" height="14" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
      <path d="M 1.5 11.5 L 8.5 1.5 L 16.5 11.5" fill="none" stroke="#bdcfe2" strokeWidth="1" />
    </svg>
  );
}

/**
 * Only the operator LIVE warm-up mounts this, inside its existing covered drawing. Gradients draw in their own
 * tiles, both with and without a path, at whole and half pixels and over opaque/clear backing. The promoted copies
 * under small rounded and slanted clips ask for the HardwareImage/AnalyticClip program before a live look needs it.
 * The cells sit above the opaque scene drawings and below the existing black cover.
 * All cells fit within 160 x 96 CSS pixels. Nothing moves, captures a document, or survives the warm-up.
 */
function Drawing() {
  let cell = 0;
  const samples = Object.entries(LIVE_WARM_GRADIENTS).flatMap(([name, gradient]) =>
    [false, true].flatMap((path) =>
      [0, 0.5].flatMap((half) =>
        [false, true].map((clear) => {
          const i = cell++;
          return (
            <div
              key={`${name}-${String(path)}-${String(half)}-${String(clear)}`}
              data-live-warm-gradient={name}
              style={{
                ...BOX,
                left: (i % 8) * 20 + half,
                top: Math.floor(i / 8) * 16 + half,
                background: clear ? 'transparent' : '#102130',
                willChange: 'transform',
              }}
            >
              <span style={{ position: 'absolute', inset: 0, backgroundImage: gradient }} />
              {path && <Path />}
            </div>
          );
        }),
      ),
    ),
  );
  const clips = [false, true].flatMap((rounded) =>
    [0, 0.5].flatMap((half) =>
      [1, 0.78].map((scale) => {
        const i = cell++;
        return (
          <div
            key={`clip-${String(rounded)}-${String(half)}-${String(scale)}`}
            data-live-warm-composite=""
            style={{
              ...BOX,
              left: (i % 8) * 20 + half,
              top: Math.floor(i / 8) * 16 + half,
              overflow: 'hidden',
              borderRadius: rounded ? 3 : 0,
              clipPath: rounded ? undefined : 'polygon(0 0, 100% 0, 100% 80%, 70% 100%, 0 100%)',
              willChange: 'transform',
            }}
          >
            <span
              data-live-warm-opacity={scale === 1 ? '0.5' : '0.999'}
              style={{
                position: 'absolute',
                opacity: scale === 1 ? 0.5 : 0.999,
                inset: -2,
                backgroundImage: LIVE_WARM_GRADIENTS.surface,
                transform: `translate3d(0.5px, 0.5px, 0) scaleX(${String(scale)})`,
                willChange: 'transform, opacity',
              }}
            />
            <Path />
          </div>
        );
      }),
    ),
  );
  return (
    <div
      data-live-appearance-warm-up=""
      aria-hidden="true"
      inert
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        zIndex: 1,
        width: 160,
        height: 96,
        pointerEvents: 'none',
      }}
    >
      {samples}
      {clips}
      {[2, 3].map((zIndex) => (
        <div
          key={zIndex}
          data-live-warm-black-cover=""
          style={{ position: 'absolute', inset: -2, background: '#000000', opacity: 0.999, zIndex }}
        />
      ))}
    </div>
  );
}

/**
 * The approved call stays in the covered LIVE tree. Its static drawing joins the existing native UI siblings,
 * outside the 0.999 opacity group's render target, with two black covers of its own below the final cover.
 * No new frame callback, timer or warm-up duration: the existing paint turns prepare these programs too.
 */
export function LiveAppearanceWarmUp() {
  const anchor = useRef<HTMLSpanElement>(null);
  const [native, setNative] = useState<ShadowRoot | null>(null);
  useLayoutEffect(() => {
    const tree = anchor.current?.getRootNode();
    if (!(tree instanceof ShadowRoot)) return;
    const parent = tree.host.parentElement;
    if (!parent) return;
    // Like the existing scene warm-up, its private tree isolates generated drawing from page styles.
    // The native host is explicitly removed as its owning warm-up retires.
    const host = document.createElement('div');
    host.dataset['liveAppearanceNativeWarmUp'] = '';
    host.setAttribute('aria-hidden', 'true');
    host.inert = true;
    Object.assign(host.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: '160px',
      height: '96px',
      zIndex: '1',
      pointerEvents: 'none',
      visibility: 'hidden',
    });
    const drawing = host.attachShadow({ mode: 'closed' });
    parent.append(host);
    setNative(drawing);
    const fit = () => {
      const placement = nativeWarmPlacement(
        parent.getBoundingClientRect(),
        parent.offsetWidth,
        parent.offsetHeight,
        devicePixelRatio,
      );
      if (!placement) return;
      Object.assign(host.style, {
        left: `${String(placement.left)}px`,
        top: `${String(placement.top)}px`,
        transform: placement.transform,
        transformOrigin: placement.transformOrigin,
        visibility: 'visible',
      });
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(parent);
    return () => {
      resize.disconnect();
      host.remove();
    };
  }, []);
  return (
    <>
      <span ref={anchor} aria-hidden="true" style={{ display: 'none' }} />
      {native ? createPortal(<Drawing />, native) : <Drawing />}
    </>
  );
}
