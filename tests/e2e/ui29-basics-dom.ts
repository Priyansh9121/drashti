import type { Page } from '@playwright/test';
import type { BasicsCheck, BasicsObservation } from './ui29-basics-contract';
import { measureBasicsScrolling, NATIVE_BASICS_STRIP } from './ui29-basics-scroll';

export interface BasicsTextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  baseline: number;
  xCentre: number;
}
interface NativeField {
  selector: string;
  x: number;
  y: number;
  width: number;
  height: number;
  padding: number[];
  label: { selector: string; x: number; y: number; width: number; height: number; baseline: number } | null;
}
export interface DomBasicsResult {
  observation: BasicsObservation;
  nativeFields: NativeField[];
  focusTargets: string[];
  ellipses: { selector: string; text: string; nativeTitle: boolean }[];
  textMetrics: Record<string, BasicsTextBox>;
  rows: string[][];
  scrollEvidence?: unknown[];
}

/** Measures the mounted operator document. No component fixture, mirror input or picture is used. */
export async function measureBasicsDom(
  page: Page,
  scope: string,
  selectors: string[],
  scrollbars: 'native' | 'classic11' = 'native',
): Promise<DomBasicsResult> {
  const result: DomBasicsResult = await page.evaluate(
    ({ scope, selectors, nativeStrip }) => {
      const checks: BasicsCheck[] = [];
      const unmeasured: string[] = [];
      const add = (
        kind: BasicsCheck['kind'],
        element: string,
        actual: number,
        expected?: number,
        detail?: string,
      ) => {
        checks.push({
          kind,
          element,
          actual,
          ...(expected === undefined ? {} : { expected }),
          ...(detail ? { detail } : {}),
        });
      };
      const path = (node: Element): string => {
        if (node.id && document.querySelectorAll(`#${CSS.escape(node.id)}`).length === 1)
          return `#${CSS.escape(node.id)}`;
        const test = node.getAttribute('data-testid');
        const named = test ? `[data-testid="${CSS.escape(test)}"]` : null;
        if (named && document.querySelectorAll(named).length === 1) return named;
        const parts: string[] = [];
        let at: Element | null = node;
        while (at && at !== document.documentElement) {
          const position = at.parentElement ? [...at.parentElement.children].indexOf(at) + 1 : 1;
          parts.unshift(`${at.tagName.toLowerCase()}:nth-child(${position})`);
          at = at.parentElement;
        }
        return `html > ${parts.join(' > ')}`;
      };
      const stripOf = (node: Element) => {
        const strip = node.closest(nativeStrip);
        return strip && getComputedStyle(strip).gridAutoFlow.startsWith('column') ? strip : null;
      };
      const nativeCardGrid = (node: Element) => {
        if (!node.matches('[data-testid="slide-thumb"],[data-testid="playlist-item"]')) return null;
        // A deck's inner slide cards remain cards even when their outer playlist item is a spanning group.
        if (
          node.matches('[data-testid="playlist-item"]') &&
          node.closest('[data-item-row]')?.matches('[data-item-group],[data-item-kind="header"]')
        )
          return null;
        const list = node.closest(
          '[data-testid="slide-list"],[data-testid="slide-rows"],[data-testid="playlist-items"]',
        );
        return list?.closest('[data-playlist-layout="grid"]') && getComputedStyle(list).display === 'grid'
          ? list
          : null;
      };
      const fluidGrids = new WeakMap<Element, boolean>();
      const fluidCard = (node: Element) => {
        const grid = nativeCardGrid(node);
        if (!grid || stripOf(node) || getComputedStyle(grid).gridAutoFlow.startsWith('column')) return false;
        const cached = fluidGrids.get(grid);
        if (cached !== undefined) return cached;
        const declarations: string[] = [];
        let readable = true;
        const inspect = (rules: CSSRuleList) => {
          for (const rule of rules) {
            if (rule instanceof CSSMediaRule && !matchMedia(rule.conditionText).matches) continue;
            if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue;
            if (rule instanceof CSSStyleRule) {
              const columns = rule.style.getPropertyValue('grid-template-columns').trim();
              if (columns) {
                try {
                  if (grid.matches(rule.selectorText)) declarations.push(columns);
                } catch {
                  readable = false;
                }
              }
            }
            if ('cssRules' in rule) inspect((rule as CSSGroupingRule).cssRules);
            if (rule instanceof CSSImportRule && rule.styleSheet) inspect(rule.styleSheet.cssRules);
          }
        };
        try {
          for (const sheet of document.styleSheets) inspect(sheet.cssRules);
        } catch {
          readable = false;
        }
        const inline = grid instanceof HTMLElement ? grid.style.gridTemplateColumns.trim() : '';
        if (inline) declarations.push(inline);
        // Actual native uniform1fr rules, not a guessed exemption for every grid or .card class.
        const uniformFr = (value: string) =>
          /^(?:1fr|minmax\(.+,\s*1fr\s*\)|repeat\(\s*(?:auto-fill|auto-fit|[1-9]\d*)\s*,\s*(?:minmax\(.+,\s*1fr\s*\)|1fr)\s*\))$/u.test(
            value,
          );
        const fluid = readable && declarations.length > 0 && declarations.every(uniformFr);
        fluidGrids.set(grid, fluid);
        return fluid;
      };
      const visible = (node: Element) => {
        const css = getComputedStyle(node),
          box = node.getBoundingClientRect();
        const strip = stripOf(node);
        if (strip && strip !== node) {
          const frame = strip.getBoundingClientRect();
          const left = frame.left + strip.clientLeft,
            right = left + strip.clientWidth;
          if (box.right <= left || box.left >= right) return false;
        }
        return (
          !node.closest('[hidden], [inert], [data-a11y-picture]') &&
          css.display !== 'none' &&
          css.visibility !== 'hidden' &&
          Number(css.opacity) !== 0 &&
          box.width > 0 &&
          box.height > 0 &&
          box.bottom > 0 &&
          box.right > 0 &&
          box.top < innerHeight &&
          box.left < innerWidth
        );
      };
      const roots = [
        ...new Set(selectors.flatMap((selector) => [...document.querySelectorAll(selector)])),
      ].filter(visible);
      const hitTarget = (node: Element): Element => {
        if (node instanceof HTMLInputElement && ['checkbox', 'radio'].includes(node.type)) {
          const label = node.labels?.[0];
          if (label?.contains(node) && visible(label)) return label;
        }
        return node;
      };
      for (const selector of selectors)
        if (![...document.querySelectorAll(selector)].some(visible))
          unmeasured.push(`missing visible root ${selector}`);
      const controlSelector =
        'button, input:not([type="hidden"]), select, textarea, a[href], [role="button"], [role="switch"], [role="slider"], [role="tab"], [role="checkbox"], [role="radio"], [tabindex]';
      const controls = [
        ...new Set(
          roots.flatMap((root) => [
            ...(root.matches(controlSelector) ? [root] : []),
            ...root.querySelectorAll(controlSelector),
          ]),
        ),
      ].filter(visible);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      const textBox = (text: Text): BasicsTextBox | null => {
        const owner = text.parentElement;
        if (!owner || !visible(owner) || !text.textContent.trim()) return null;
        const ownerStyle = getComputedStyle(owner);
        if (
          ownerStyle.clipPath === 'inset(50%)' ||
          ownerStyle.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)'
        )
          return null;
        const range = document.createRange();
        range.selectNodeContents(text);
        const box = range.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return null;
        const css = getComputedStyle(owner);
        if (!context) {
          unmeasured.push(`${path(owner)}: native font metrics unavailable`);
          return null;
        }
        context.font = css.font;
        const font = context.measureText(text.textContent),
          x = context.measureText('x');
        if (!Number.isFinite(font.fontBoundingBoxAscent) || !Number.isFinite(font.fontBoundingBoxDescent)) {
          unmeasured.push(`${path(owner)}: font bounding metrics unavailable`);
          return null;
        }
        const baseline =
          box.top +
          (box.height - font.fontBoundingBoxAscent - font.fontBoundingBoxDescent) / 2 +
          font.fontBoundingBoxAscent;
        return {
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          baseline,
          xCentre: baseline - (x.actualBoundingBoxAscent - x.actualBoundingBoxDescent) / 2,
        };
      };
      const textNodes = (root: Element) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes: Text[] = [];
        while (walker.nextNode())
          if (walker.currentNode instanceof Text && walker.currentNode.textContent.trim())
            nodes.push(walker.currentNode);
        return nodes;
      };
      const clipping = (box: { x: number; y: number; width: number; height: number }, node: Element) => {
        const strip = stripOf(node),
          stripBox = strip?.getBoundingClientRect();
        const stripLeft = stripBox && strip ? stripBox.left + strip.clientLeft : box.x;
        const stripRight = stripBox && strip ? stripLeft + strip.clientWidth : box.x + box.width;
        const visibleLeft = Math.max(box.x, stripLeft),
          visibleRight = Math.min(box.x + box.width, stripRight);
        let left = 0,
          top = 0,
          right = innerWidth,
          bottom = innerHeight;
        for (let at: Element | null = node; at; at = at.parentElement) {
          const css = getComputedStyle(at),
            rect = at.getBoundingClientRect();
          if ((css.clipPath !== 'none' && css.clipPath !== 'inset(50%)') || css.maskImage !== 'none') {
            const reason = `${path(at)}: non-rectangular clipping/mask requires actual source-specific measurement`;
            if (!unmeasured.includes(reason)) unmeasured.push(reason);
          }
          if (['hidden', 'clip', 'auto', 'scroll'].includes(css.overflowX)) {
            left = Math.max(left, rect.left + at.clientLeft);
            right = Math.min(right, rect.left + at.clientLeft + at.clientWidth);
          }
          if (['hidden', 'clip', 'auto', 'scroll'].includes(css.overflowY)) {
            top = Math.max(top, rect.top + at.clientTop);
            bottom = Math.min(bottom, rect.top + at.clientTop + at.clientHeight);
          }
        }
        return {
          x: Math.max(0, left - visibleLeft, visibleRight - right),
          y: Math.max(0, top - box.y, box.y + box.height - bottom),
          scrollX: strip ? Math.max(0, stripLeft - box.x, box.x + box.width - stripRight) : 0,
          scrollHost: strip ? path(strip) : null,
        };
      };
      const seenBox = (box: { x: number; y: number; width: number; height: number }, node: Element) => {
        let left = box.x,
          right = box.x + box.width,
          top = box.y,
          bottom = box.y + box.height;
        if (stripOf(node))
          for (let at: Element | null = node; at; at = at.parentElement) {
            const css = getComputedStyle(at),
              rect = at.getBoundingClientRect();
            if (['hidden', 'clip', 'auto', 'scroll'].includes(css.overflowX)) {
              left = Math.max(left, rect.left + at.clientLeft);
              right = Math.min(right, rect.left + at.clientLeft + at.clientWidth);
            }
            if (['hidden', 'clip', 'auto', 'scroll'].includes(css.overflowY)) {
              top = Math.max(top, rect.top + at.clientTop);
              bottom = Math.min(bottom, rect.top + at.clientTop + at.clientHeight);
            }
          }
        return { left, right, top, bottom };
      };
      const nativeFields: NativeField[] = [];
      const ellipses: DomBasicsResult['ellipses'] = [];
      const nativeText = new Map<Element, BasicsTextBox>();
      const paddingGroups = new Map<string, number[]>();
      for (const control of controls) {
        const name = path(control),
          box = control.getBoundingClientRect(),
          css = getComputedStyle(control);
        const hitBox = hitTarget(control).getBoundingClientRect();
        add('target-size', name, hitBox.width, undefined, 'actual native click-region width');
        add('target-size', name, hitBox.height, undefined, 'actual native click-region height');
        const multiline = control instanceof HTMLTextAreaElement;
        const tile = nativeCardGrid(control) !== null;
        if (
          !multiline &&
          !tile &&
          control.matches(
            'button, input:not([type="checkbox"]):not([type="radio"]), select, [role="button"], [role="switch"], [role="slider"]',
          )
        )
          add('control-height', name, box.height);
        for (const [axis, value] of Object.entries({
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
        }))
          checks.push({
            kind: 'rest-pixel',
            element: name,
            actual: value,
            detail: axis,
            ...(fluidCard(control) ? { fluidGridCard: true } : {}),
          });
        const cut = clipping(hitBox, hitTarget(control).parentElement ?? control);
        add('clipping', name, cut.x, undefined, 'control horizontal');
        add('clipping', name, cut.y, undefined, 'control vertical');
        if (cut.scrollX > 0 && cut.scrollHost)
          checks.push({
            kind: 'strip-partial-horizontal',
            element: name,
            actual: cut.scrollX,
            scrollHost: cut.scrollHost,
          });
        const fields =
          control instanceof HTMLInputElement &&
          ['text', 'search', 'email', 'url', 'tel', 'password', 'number'].includes(control.type);
        if (fields || control instanceof HTMLSelectElement) {
          const label = control.labels?.[0];
          const labelRect = label?.getBoundingClientRect();
          const labelText = label
            ? textNodes(label)
                .map(textBox)
                .find((b) => b !== null)
            : null;
          nativeFields.push({
            selector: name,
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            padding: [
              parseFloat(css.paddingLeft) + parseFloat(css.borderLeftWidth),
              parseFloat(css.paddingRight) + parseFloat(css.borderRightWidth),
            ],
            label:
              label && labelRect && labelText
                ? {
                    selector: path(label),
                    x: labelRect.x,
                    y: labelRect.y,
                    width: labelRect.width,
                    height: labelRect.height,
                    baseline: labelText.baseline,
                  }
                : null,
          });
        }
        const text = textNodes(control)
          .filter((node) => node.parentElement?.closest(controlSelector) === control)
          .map(textBox)
          .filter((b): b is BasicsTextBox => b !== null);
        if (text[0]) nativeText.set(control, text[0]);
        const singleLine = text.every((t) => Math.abs(t.y - (text[0]?.y ?? 0)) <= 0.5);
        if (singleLine)
          for (const t of text) add('text-centre', name, t.y + t.height / 2, box.y + box.height / 2);
        const icons = [...control.querySelectorAll('svg')].filter(
          (icon) => visible(icon) && icon.closest(controlSelector) === control,
        );
        const padding = [css.paddingLeft, css.paddingTop, css.paddingRight, css.paddingBottom].map(
          parseFloat,
        );
        const paddingGroup = `${control.tagName}/${box.height}/${text.length === 0 && !fields ? 'icon' : 'text'}`;
        const referencePadding = paddingGroups.get(paddingGroup) ?? padding;
        paddingGroups.set(paddingGroup, referencePadding);
        for (let side = 0; side < padding.length; side++) {
          add('padding', name, padding[side] ?? Number.NaN, referencePadding[side], `side ${side}`);
          add('spacing-grid', name, padding[side] ?? Number.NaN, undefined, `padding side ${side}`);
        }
        for (const icon of icons) {
          const iconBox = icon.getBoundingClientRect();
          if (text.length === 0 && !fields && !(control instanceof HTMLSelectElement)) {
            add('icon-square', name, box.width, box.height);
            add(
              'icon-centre',
              `${name} svg`,
              iconBox.x + iconBox.width / 2,
              box.x + box.width / 2,
              'horizontal',
            );
            add(
              'icon-centre',
              `${name} svg`,
              iconBox.y + iconBox.height / 2,
              box.y + box.height / 2,
              'vertical',
            );
          } else if (text[0])
            add('icon-text-centre', `${name} svg`, iconBox.y + iconBox.height / 2, text[0].xCentre);
        }
      }
      // The original text nodes, including Gujarati/Devanagari marks; pictures and hidden screen-reader copies are separate.
      const allText = [...new Set(roots.flatMap(textNodes))];
      for (const node of allText) {
        const owner = node.parentElement,
          text = textBox(node);
        if (!owner || !text || owner.closest('svg, script, style, [data-a11y-picture]')) continue;
        const css = getComputedStyle(owner);
        if (css.clipPath === 'inset(50%)' || css.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)')
          continue;
        const name = path(owner),
          cut = clipping(text, owner);
        add(
          'line-height-pixel',
          name,
          parseFloat(css.lineHeight),
          undefined,
          'actual computed line height; normal/unavailable remains unmeasured',
        );
        const ellipsis = owner.closest<HTMLElement>('[title]');
        if (css.textOverflow === 'ellipsis' && cut.x > 0)
          ellipses.push({
            selector: name,
            text: owner.textContent.trim(),
            nativeTitle: ellipsis?.title === owner.textContent.trim(),
          });
        else add('clipping', name, cut.x, undefined, 'text horizontal');
        add('clipping', name, cut.y, undefined, 'text vertical/matras/descenders');
        if (cut.scrollX > 0 && cut.scrollHost)
          checks.push({
            kind: 'strip-partial-horizontal',
            element: name,
            actual: cut.scrollX,
            scrollHost: cut.scrollHost,
          });
        add('rest-pixel', name, text.x, undefined, 'text left');
        add('rest-pixel', name, text.y, undefined, 'text top');
      }
      // Only actual siblings in one rendered flex/grid row are compared; wrapping creates another row.
      const parents = [
        ...new Set(controls.map((c) => c.parentElement).filter((p): p is HTMLElement => p !== null)),
      ];
      const rows: string[][] = [];
      const layoutContainers = [
        ...new Set(roots.flatMap((root) => [root, ...root.querySelectorAll('*')])),
      ].filter(visible);
      for (const container of layoutContainers) {
        const css = getComputedStyle(container);
        if (!['flex', 'inline-flex', 'grid', 'inline-grid'].includes(css.display) || container.closest('svg'))
          continue;
        if (!controls.includes(container))
          for (const [side, value] of [
            css.paddingTop,
            css.paddingRight,
            css.paddingBottom,
            css.paddingLeft,
          ].entries())
            add('spacing-grid', path(container), parseFloat(value), undefined, `layout padding side ${side}`);
        if ([...container.children].filter(visible).length < 2) continue;
        for (const [axis, gap] of [
          ['column', css.columnGap],
          ['row', css.rowGap],
        ] as const) {
          if (gap === 'normal') continue;
          if (/^\d+(?:\.\d+)?px$/u.test(gap))
            add('spacing-grid', path(container), parseFloat(gap), undefined, `${axis} gap`);
          else unmeasured.push(`${path(container)}: unresolved ${axis} gap ${gap}`);
        }
      }
      for (const parent of parents) {
        const css = getComputedStyle(parent);
        if (
          !['flex', 'inline-flex', 'grid', 'inline-grid'].includes(css.display) ||
          css.flexDirection === 'column'
        )
          continue;
        const members = controls
          .filter((c) => c.parentElement === parent)
          .sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
        let remaining = members;
        while (remaining.length > 0) {
          const first = remaining[0];
          if (!first) break;
          const firstBox = first.getBoundingClientRect(),
            firstText = nativeText.get(first);
          const row = remaining.filter((c) => {
            const b = c.getBoundingClientRect();
            return Math.min(b.bottom, firstBox.bottom) > Math.max(b.top, firstBox.top);
          });
          remaining = remaining.filter((member) => !row.includes(member));
          rows.push(row.map(path));
          let firstGap: number | null = null;
          const firstIcon = first.querySelector('svg')?.getBoundingClientRect();
          for (let i = 0; i < row.length; i++) {
            const member = row[i];
            if (!member) continue;
            const name = path(member),
              box = member.getBoundingClientRect(),
              text = nativeText.get(member);
            add('row-top', name, box.top, firstBox.top);
            add('row-height', name, box.height, firstBox.height);
            if (text && firstText) add('row-baseline', name, text.baseline, firstText.baseline);
            const previous = row[i - 1];
            if (previous) {
              const gap = box.left - previous.getBoundingClientRect().right;
              firstGap ??= gap;
              add('equal-gap', name, gap, firstGap);
              add('spacing-grid', name, gap, undefined, 'gap');
            }
            const icon = member.querySelector('svg')?.getBoundingClientRect();
            if (icon && firstIcon) {
              add('icon-size', `${name} svg`, icon.width, firstIcon.width);
              add('icon-size', `${name} svg`, icon.height, firstIcon.height);
            }
          }
        }
      }
      // Label columns are compared within the same form/fieldset/panel, not across unrelated side-by-side forms.
      const stacked = nativeFields.filter(
        (field) => field.label && field.label.y + field.label.height <= field.y,
      );
      for (const field of stacked) {
        const peers = stacked.filter((other) => {
          const groupA = field.label
            ? document.querySelector(field.label.selector)?.parentElement?.parentElement
            : null;
          const groupB = other.label
            ? document.querySelector(other.label.selector)?.parentElement?.parentElement
            : null;
          if (!groupA || groupA !== groupB) return false;
          const style = getComputedStyle(groupA);
          if (style.display.includes('flex') && !style.flexDirection.startsWith('column'))
            return field.x === other.x;
          const columns = style.display.includes('grid')
            ? style.gridTemplateColumns.trim().split(/\s+/u).length
            : 1;
          const groupBox = groupA.getBoundingClientRect();
          const column = (value: number) => Math.floor((value - groupBox.x) / (groupBox.width / columns));
          return column(field.x) === column(other.x);
        });
        const first = peers[0];
        if (!field.label || !first?.label) continue;
        add('label-left', field.label.selector, field.label.x, first.label.x);
        const gap = field.y - field.label.y - field.label.height,
          firstGap = first.y - first.label.y - first.label.height;
        add('label-gap', field.selector, gap, firstGap);
        add('spacing-grid', field.selector, gap, undefined, 'label gap');
      }
      // Overlap is judged between peer hit boxes, never between a control and its own text/icon.
      for (let i = 0; i < controls.length; i++) {
        const a = controls[i];
        if (!a) continue;
        for (const b of controls.slice(i + 1)) {
          const hitA = hitTarget(a),
            hitB = hitTarget(b);
          if (hitA.contains(hitB) || hitB.contains(hitA)) continue;
          const aa = seenBox(hitA.getBoundingClientRect(), hitA),
            bb = seenBox(hitB.getBoundingClientRect(), hitB);
          const x = Math.min(aa.right, bb.right) - Math.max(aa.left, bb.left),
            y = Math.min(aa.bottom, bb.bottom) - Math.max(aa.top, bb.top);
          if (x > 0 && y > 0) add('overlap', `${path(a)} / ${path(b)}`, Math.min(x, y));
        }
        for (const textNode of allText) {
          const owner = textNode.parentElement;
          if (!owner || hitTarget(a).contains(owner) || owner.contains(hitTarget(a))) continue;
          const text = textBox(textNode);
          if (!text) continue;
          const aa = seenBox(hitTarget(a).getBoundingClientRect(), hitTarget(a));
          const bb = seenBox(text, owner);
          const x = Math.min(aa.right, bb.right) - Math.max(aa.left, bb.left);
          const y = Math.min(aa.bottom, bb.bottom) - Math.max(aa.top, bb.top);
          if (x > 0 && y > 0) add('overlap', `${path(a)} / text ${path(owner)}`, Math.min(x, y));
        }
      }
      const heads = [
        ...new Set(
          roots.flatMap((root) => [...root.querySelectorAll('[data-strip], [role="columnheader"]')]),
        ),
      ].filter(visible);
      for (const head of heads) {
        const b = head.getBoundingClientRect();
        const peers = heads.filter(
          (other) => Math.round(other.getBoundingClientRect().top / 4) === Math.round(b.top / 4),
        );
        const first = peers[0];
        if (!first || peers.length < 2) continue;
        const firstBox = first.getBoundingClientRect();
        add('header-height', path(head), b.height, firstBox.height);
        add('column-edge', path(head), b.top, firstBox.top, 'header top edge across columns');
        const ownText = textNodes(head)
          .map(textBox)
          .find((v) => v !== null);
        const firstText = textNodes(first)
          .map(textBox)
          .find((v) => v !== null);
        if (ownText && firstText) add('header-baseline', path(head), ownText.baseline, firstText.baseline);
      }
      add('horizontal-scroll', 'document', Math.max(0, document.documentElement.scrollWidth - innerWidth));
      // The picture itself is excluded from operator text checks, but its frame must not shift later controls by a fraction.
      const pictures = [
        ...new Set(
          roots.flatMap((root) => [
            ...(root.matches('[data-testid="live-preview"]') ? [root] : []),
            ...root.querySelectorAll('[data-testid="live-preview"]'),
          ]),
        ),
      ];
      for (const picture of pictures) {
        const rect = picture.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && !picture.closest('[hidden],[inert]'))
          add(
            'picture-height-pixel',
            path(picture),
            rect.height,
            undefined,
            'actual native LIVE frame, not inferred16:9 arithmetic',
          );
      }
      for (const bar of layoutContainers.filter(
        (node) =>
          node.matches('[data-arrangement-slot="top"],[data-arrangement-slot="bar"]') ||
          node.parentElement?.matches('[data-arrangement-slot="top"],[data-arrangement-slot="bar"]'),
      )) {
        const css = getComputedStyle(bar);
        add(
          'bar-layout-space',
          path(bar),
          parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth),
          undefined,
          'canonical top/clear bar paint takes zero layout space; native conditional Quick row is separate',
        );
      }
      const observation: BasicsObservation = {
        source: 'real-app-dom',
        scope,
        roots: roots.length,
        controls: controls.length,
        checks,
        unmeasured,
      };
      return {
        observation,
        nativeFields,
        focusTargets: controls
          .filter(
            (c) =>
              !c.matches(':disabled, [aria-disabled="true"]') &&
              (c instanceof HTMLElement ? c.tabIndex >= 0 : false),
          )
          .map(path),
        ellipses,
        textMetrics: Object.fromEntries([...nativeText].map(([node, metric]) => [path(node), metric])),
        rows,
      };
    },
    { scope, selectors, nativeStrip: NATIVE_BASICS_STRIP },
  );
  await measureNativeText(page, result);
  const scrolling = await measureBasicsScrolling(
    page,
    selectors,
    scrollbars === 'classic11' ? 11 : undefined,
  );
  result.observation.scrollers = scrolling.scrollers;
  result.observation.monitorFrames = scrolling.monitorFrames;
  result.scrollEvidence = scrolling.evidence;
  const metrics = { ...result.textMetrics, ...basicsNativeMetrics(result) };
  for (const row of result.rows) {
    const measured = row.flatMap((element) =>
      metrics[element] ? [{ element, metric: metrics[element] }] : [],
    );
    const first = measured[0];
    if (first)
      for (const member of measured)
        result.observation.checks.push({
          kind: 'row-baseline',
          element: member.element,
          actual: member.metric.baseline,
          expected: first.metric.baseline,
        });
  }
  return result;
}

interface CdpNode {
  nodeId: number;
  backendNodeId: number;
  nodeType: number;
  nodeValue: string;
  children?: CdpNode[];
  shadowRoots?: CdpNode[];
}

/** Chromium's actual UA-shadow text, rather than a synthetic input/canvas mirror. */
async function measureNativeText(page: Page, result: DomBasicsResult) {
  if (result.nativeFields.length === 0) return;
  const session = await page.context().newCDPSession(page);
  try {
    const { root } = await session.send('DOM.getDocument', { depth: -1, pierce: true });
    for (const field of result.nativeFields) {
      const found = await session.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: field.selector,
      });
      if (!found.nodeId) {
        result.observation.unmeasured.push(`${field.selector}: native field disappeared`);
        continue;
      }
      const described = (await session.send('DOM.describeNode', {
        nodeId: found.nodeId,
        depth: -1,
        pierce: true,
      })) as { node: CdpNode };
      const texts: CdpNode[] = [];
      const visit = (node: CdpNode) => {
        if (node.nodeType === 3 && node.nodeValue.trim()) texts.push(node);
        for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) visit(child);
      };
      visit(described.node);
      let metric: BasicsTextBox | null = null;
      for (const text of texts) {
        const resolved = (await session.send('DOM.resolveNode', { backendNodeId: text.backendNodeId })) as {
          object: { objectId?: string };
        };
        const objectId = resolved.object.objectId;
        if (!objectId) continue;
        try {
          const measured = (await session.send('Runtime.callFunctionOn', {
            objectId,
            returnByValue: true,
            functionDeclaration: `function () {
              const range = this.ownerDocument.createRange(); range.selectNodeContents(this);
              const box = range.getBoundingClientRect(), css = getComputedStyle(this.parentElement);
              if (!box.width || !box.height || css.visibility === 'hidden' || css.display === 'none') return null;
              const context = this.ownerDocument.createElement('canvas').getContext('2d');
              if (!context) return null; context.font = css.font;
              const metrics = context.measureText(this.textContent), x = context.measureText('x');
              if (!Number.isFinite(metrics.fontBoundingBoxAscent) || !Number.isFinite(metrics.fontBoundingBoxDescent)) return null;
              const baseline = box.top + (box.height - metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 + metrics.fontBoundingBoxAscent;
              return {x:box.x,y:box.y,width:box.width,height:box.height,baseline,
                xCentre:baseline-(x.actualBoundingBoxAscent-x.actualBoundingBoxDescent)/2};
            }`,
          })) as { result: { value?: BasicsTextBox | null }; exceptionDetails?: unknown };
          if (measured.exceptionDetails) throw new Error('native text measurement failed');
          if (measured.result.value) {
            metric = measured.result.value;
            break;
          }
        } finally {
          await session.send('Runtime.releaseObject', { objectId });
        }
      }
      if (!metric) {
        result.observation.unmeasured.push(
          `${field.selector}: actual native text/placeholder bounds unavailable`,
        );
        continue;
      }
      const add = (kind: BasicsCheck['kind'], actual: number, expected: number, detail: string) =>
        result.observation.checks.push({ kind, element: field.selector, actual, expected, detail });
      add('text-centre', metric.y + metric.height / 2, field.y + field.height / 2, 'actual UA-shadow text');
      add('text-inset', metric.x - field.x, field.padding[0] ?? Number.NaN, 'left padding');
      add(
        'text-inset',
        field.x + field.width - metric.x - metric.width,
        field.padding[1] ?? Number.NaN,
        'right padding',
      );
      if (field.label && field.label.x + field.label.width <= field.x)
        add('inline-baseline', metric.baseline, field.label.baseline, 'native field / inline label');
      result.observation.checks.push({
        kind: 'rest-pixel',
        element: field.selector,
        actual: metric.y,
        detail: 'native text top',
      });
      nativeMetrics.set(result, { ...(nativeMetrics.get(result) ?? {}), [field.selector]: metric });
    }
  } catch (error) {
    result.observation.unmeasured.push(`native text CDP unavailable: ${String(error)}`);
  } finally {
    await session.detach();
  }
}
const nativeMetrics = new WeakMap<DomBasicsResult, Record<string, BasicsTextBox>>();
export const basicsNativeMetrics = (result: DomBasicsResult) => nativeMetrics.get(result) ?? {};
export async function basicsNativeMetric(page: Page, result: DomBasicsResult, selector: string) {
  const metrics = basicsNativeMetrics(result);
  const key = await page
    .locator(selector)
    .evaluate(
      (node, candidates) =>
        candidates.find((candidate) => document.querySelector(candidate) === node) ?? null,
      Object.keys(metrics),
    );
  return key ? metrics[key] : undefined;
}

/** Keyboard modality first; rings are measured on the actual focused element and its clipping ancestors. */
export async function measureBasicsFocus(
  page: Page,
  result: DomBasicsResult,
  afterKeyboardEntrance?: () => Promise<void>,
) {
  if (result.focusTargets.length === 0) {
    result.observation.unmeasured.push('no enabled keyboard target');
    return;
  }
  await page.keyboard.press('Tab');
  // Diagnostic boundary for the granted real-App pilot; default sweep behavior is unchanged.
  await afterKeyboardEntrance?.();
  for (const selector of result.focusTargets) {
    const node = page.locator(selector);
    await node.focus();
    const checks = await node.evaluate((element, name): BasicsCheck[] => {
      const css = getComputedStyle(element),
        rect = element.getBoundingClientRect();
      const transparent =
        css.outlineColor === 'transparent' ||
        /^rgba\([^)]*,\s*0(?:\.0+)?\)$/u.test(css.outlineColor) ||
        /\/\s*0(?:\.0+)?\)$/u.test(css.outlineColor);
      const outline =
        !['none', 'hidden'].includes(css.outlineStyle) && !transparent ? parseFloat(css.outlineWidth) : 0;
      // A box-shadow ring without an outline needs a measured source-specific bound, not a guessed blur extent.
      const ring = document.activeElement === element && element.matches(':focus-visible') && outline > 0;
      const extent = Math.max(0, outline + parseFloat(css.outlineOffset));
      let left = 0,
        top = 0,
        right = innerWidth,
        bottom = innerHeight;
      for (let at = element.parentElement; at; at = at.parentElement) {
        const s = getComputedStyle(at),
          b = at.getBoundingClientRect();
        if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowX)) {
          left = Math.max(left, b.left + at.clientLeft);
          right = Math.min(right, b.left + at.clientLeft + at.clientWidth);
        }
        if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowY)) {
          top = Math.max(top, b.top + at.clientTop);
          bottom = Math.min(bottom, b.top + at.clientTop + at.clientHeight);
        }
      }
      return [
        { kind: 'focus-ring', element: name, actual: ring ? 1 : 0 },
        {
          kind: 'focus-clipping',
          element: name,
          actual: Math.max(
            0,
            left - rect.left + extent,
            rect.right + extent - right,
            top - rect.top + extent,
            rect.bottom + extent - bottom,
          ),
        },
      ];
    }, selector);
    result.observation.checks.push(...checks);
  }
}
