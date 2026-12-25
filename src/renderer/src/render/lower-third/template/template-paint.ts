import type { TemplatePaintPose29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-frame';
import type { TemplatePhaseClock29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-clock';

export type TemplatePaintStyle29 = Pick<
  CSSStyleDeclaration,
  | 'opacity'
  | 'transform'
  | 'clipPath'
  | 'strokeDashoffset'
  | 'strokeDasharray'
  | 'transformBox'
  | 'transformOrigin'
>;
export interface TemplatePaintFace29 {
  style: TemplatePaintStyle29;
  setAttribute(name: string, value: string): void;
}
export interface TemplatePaintTarget29 {
  id: string;
  style: TemplatePaintStyle29;
  role: 'paint' | 'ground' | 'words' | 'logo';
  ground: string | null;
  follows: string | null;
  shape: TemplatePaintFace29 | null;
  light: TemplatePaintFace29 | null;
}
export interface TemplatePaintRoot29 {
  style: TemplatePaintStyle29;
  readonly isConnected: boolean;
}
export interface TemplatePaintBinding29 {
  root: TemplatePaintRoot29;
  ornaments: { style: TemplatePaintStyle29 } | null;
  targets: ReadonlyMap<string, TemplatePaintTarget29>;
}
export type TemplatePaintClock29 = Pick<
  TemplatePhaseClock29,
  'alpha' | 'loopMode' | 'loopProgress' | 'loopScale'
>;

import { TEMPLATE_PAINT_REST_29 as REST } from '../../../../../shared/lower-thirds/templates/lower-third-template-frame';

/** Cache already-created style targets. The core has no DOM, geometry or text-content API. */
export function prepareTemplatePaint29(
  root: TemplatePaintRoot29,
  source: readonly TemplatePaintTarget29[],
  ornaments: { style: TemplatePaintStyle29 } | null,
): TemplatePaintBinding29 | null {
  const targets = new Map<string, TemplatePaintTarget29>();
  for (const target of source) {
    if (!target.id || targets.has(target.id)) return null;
    targets.set(target.id, target);
  }
  for (const target of targets.values()) {
    if (target.role === 'words' && !target.ground) return null;
    if (target.ground && targets.get(target.ground)?.role !== 'ground') return null;
    if (target.follows) {
      const followed = targets.get(target.follows);
      if (followed?.role !== 'words' || followed.follows) return null;
    }
  }
  for (const target of targets.values()) {
    if (target.role !== 'paint') continue;
    target.style.transformBox = 'fill-box';
    target.style.transformOrigin = 'center';
    for (const shape of [target.shape, target.light]) shape?.setAttribute('pathLength', '1');
    if (target.shape) target.shape.style.strokeDasharray = '1 1';
    if (target.light) target.light.style.strokeDasharray = '0.14 1';
  }
  return { root, targets, ornaments };
}

/** Browser-only collector; actual native DOM coverage remains a separate runtime gate. */
export function bindTemplatePaint29(root: HTMLElement): TemplatePaintBinding29 | null {
  const targets: TemplatePaintTarget29[] = [];
  for (const element of root.querySelectorAll<HTMLElement | SVGElement>('[data-lt29-target]')) {
    const id = element.dataset['lt29Target'],
      role = element.dataset['lt29Role'];
    if (!id || (role !== 'paint' && role !== 'ground' && role !== 'words' && role !== 'logo')) return null;
    targets.push({
      id,
      role,
      style: element.style,
      ground: element.dataset['lt29Ground'] ?? null,
      follows: element.dataset['lt29Follows'] ?? null,
      shape: element.querySelector<SVGElement>('[data-lt29-shape]'),
      light: element.querySelector<SVGElement>('[data-lt29-light]'),
    });
  }
  return prepareTemplatePaint29(
    root,
    targets,
    root.querySelector<HTMLElement | SVGElement>('[data-lt29-ornaments]'),
  );
}

/** Write only the declared paint properties; native typography/content is not exposed to this core. */
export function paintTemplateParts29(
  binding: TemplatePaintBinding29,
  poses: ReadonlyMap<string, TemplatePaintPose29>,
  clock: TemplatePaintClock29,
): boolean {
  if (
    !binding.root.isConnected ||
    ![clock.alpha, clock.loopScale].every(Number.isFinite) ||
    (clock.loopProgress !== null && !Number.isFinite(clock.loopProgress))
  )
    return false;
  if (clock.loopMode === 'opacity' && (!binding.ornaments || clock.loopScale < 0 || clock.loopScale > 0.03))
    return false;
  for (const value of poses.values()) if (!Object.values(value).every(Number.isFinite)) return false;
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const set = (
    style: TemplatePaintStyle29,
    key: 'opacity' | 'transform' | 'clipPath' | 'strokeDashoffset',
    value: string,
  ) => {
    if (style[key] !== value) style[key] = value;
  };
  const looping = clock.loopMode !== null;
  const q = (id: string, target: TemplatePaintTarget29): TemplatePaintPose29 =>
    (looping && target.role !== 'paint') || clock.loopMode === 'opacity'
      ? REST
      : (poses.get(target.follows ?? id) ?? REST);
  const grounds = new Map<string, number>();
  for (const [id, target] of binding.targets)
    if (target.role === 'ground') grounds.set(id, clamp(q(id, target).opacity));
  set(binding.root.style, 'opacity', String(clamp(clock.alpha)));
  if (binding.ornaments) {
    const pass =
      clock.loopMode === 'opacity' && clock.loopProgress !== null
        ? 1 - clock.loopScale * Math.sin(Math.PI * clamp(clock.loopProgress))
        : 1;
    set(binding.ornaments.style, 'opacity', String(pass));
  }
  for (const [id, target] of binding.targets) {
    const value = q(id, target),
      alpha = clamp(value.opacity);
    if (target.role !== 'paint') {
      const floor = target.ground ? grounds.get(target.ground) : undefined;
      set(target.style, 'opacity', String(floor === undefined ? alpha : Math.min(alpha, floor)));
      continue;
    }
    set(target.style, 'opacity', String(alpha));
    const transforms: string[] = [];
    if (value.x || value.y) transforms.push(`translate(${String(value.x)}px, ${String(value.y)}px)`);
    if (value.rotateZ) transforms.push(`rotate(${String(value.rotateZ)}deg)`);
    if (value.scaleX !== 1 || value.scaleY !== 1)
      transforms.push(`scale(${String(value.scaleX)}, ${String(value.scaleY)})`);
    set(target.style, 'transform', transforms.join(' '));
    const aperture = clamp(value.aperture);
    set(
      target.style,
      'clipPath',
      aperture < 1 ? `inset(0 ${String(50 * (1 - aperture))}% 0 ${String(50 * (1 - aperture))}%)` : '',
    );
    if (target.shape) set(target.shape.style, 'strokeDashoffset', String(1 - clamp(value.strokeProgress)));
    if (target.light) {
      const p = clamp(value.lightProgress);
      set(target.light.style, 'opacity', String(p > 0 && p < 1 ? 0.85 * Math.sin(Math.PI * p) : 0));
      set(target.light.style, 'strokeDashoffset', String(-p * 0.86));
    }
  }
  return true;
}
