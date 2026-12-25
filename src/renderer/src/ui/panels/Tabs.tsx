import { useConsoleTabPage30 } from '../buttons/use-console-page';
import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { cx } from '../drawing/cx';
import { newMotionNow, whenArrived } from './fold';
import type { Icon } from '../drawing/icons';
import { duration, glideFrom } from '../movement/motion';
import { usePlace31 } from '../dialogs/notice-arrival';
import { consoleChoicePaintOwned30 } from '../buttons/choice-paint-owned';
import { ConsoleChoicePill } from '../buttons/ConsoleChoicePill';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: Icon;
  /** A count or badge after the label. */
  extra?: ReactNode;
}

/** The id of a tab's panel, for TabPanel. */
export const tabPanelId = (group: string, id: string) => `${group}-panel-${id}`;
const tabId = (group: string, id: string) => `${group}-tab-${id}`;

/**
 * Tabs: one is chosen; the arrow keys, Home and End move between them
 * (only the chosen one is in the Tab order).
 */
export function Tabs<T extends string>({
  group,
  label,
  items,
  value,
  onChange,
  size = 'md',
  shrink = false,
  expanded,
  className,
}: {
  /** A name unique in the window, for the ids that tie tabs to panels. */
  group: string;
  label: string;
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  size?: 'sm' | 'md';
  /** In a narrow row the tabs narrow too, their words cut off (whole in their tooltip). */
  shrink?: boolean;
  /**
   * Where the panels fold away (the slide editor's ribbon in a short window: a22-ribbonfold), whether the chosen
   * tab's panel shows now, said on that tab; left out where they never fold.
   */
  expanded?: boolean;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const legacyUnderline = useRef<HTMLSpanElement>(null),
    legacyWas = useRef<DOMRect | null>(null);
  const ownsChoice = consoleChoicePaintOwned30();
  useLayoutEffect(() => {
    if (ownsChoice) return;
    const node = legacyUnderline.current;
    glideFrom(node, legacyWas.current);
    legacyWas.current = node?.getBoundingClientRect() ?? null;
  }, [value, ownsChoice]);
  const move = (e: KeyboardEvent) => {
    const i = items.findIndex((t) => t.id === value);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % items.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    const item = items[next];
    if (!item) return;
    e.preventDefault();
    onChange(item.id);
    list.current?.querySelector<HTMLButtonElement>(`#${CSS.escape(tabId(group, item.id))}`)?.focus();
  };
  return (
    <div
      ref={list}
      data-console-choice-group=""
      role="tablist"
      aria-label={label}
      onKeyDown={move}
      className={cx('flex items-center gap-0.5', shrink && 'min-w-0', className)}
    >
      <ConsoleChoicePill group={`tabs:${group}`} value={value} />
      {items.map((t) => {
        const selected = t.id === value;
        const IconShape = t.icon;
        return (
          <button
            key={t.id}
            id={tabId(group, t.id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-expanded={selected && expanded !== undefined ? expanded : undefined}
            aria-controls={tabPanelId(group, t.id)}
            tabIndex={selected ? 0 : -1}
            data-testid={`${group}-tab-${t.id}`}
            data-key31={selected ? undefined : 'quiet'}
            title={shrink ? t.label : undefined}
            onClick={() => onChange(t.id)}
            className={cx(
              'relative inline-flex items-center gap-1.5 rounded-md font-medium transition-colors',
              shrink && 'min-w-0',
              size === 'sm' ? 'h-7 px-2 text-xs' : 'h-8 px-3 text-sm',
              selected ? 'bg-panel-3 text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
            )}
          >
            {IconShape && (
              <IconShape size={size === 'sm' ? 14 : 16} aria-hidden="true" className="shrink-0" />
            )}
            {shrink ? <span className="min-w-0 truncate">{t.label}</span> : t.label}
            {t.extra}
            {selected && !ownsChoice && (
              <span
                ref={legacyUnderline}
                aria-hidden="true"
                data-glide=""
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-second"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Lively (alpha.24): as another tab is chosen, its panel arrives (app.css, data-lively="arrive"); never as it is first
 * drawn (a dialog opening with it rises already), and held as every newer motion is (ui/panels/fold.ts: the window opened,
 * a graphics chip, not Off or reduced motion, the show quiet).
 */
function useTabArrival(id: string, panel: RefObject<HTMLDivElement | null>): boolean {
  const [seen, setSeen] = useState({ id, arriving: false });
  if (seen.id !== id) setSeen({ id, arriving: !consoleChoicePaintOwned30() && newMotionNow() === 'lively' });
  useLayoutEffect(() => {
    if (!seen.arriving) return;
    return whenArrived(
      panel.current ?? { getAnimations: () => [] },
      () => {
        setSeen((s) => ({ ...s, arriving: false }));
      },
      duration('dur-arrive') + 200,
    );
  }, [panel, seen]);
  return seen.arriving && seen.id === id;
}

/** The panel a tab shows. */
export function TabPanel({
  group,
  id,
  children,
  className,
}: {
  group: string;
  id: string;
  children: ReactNode;
  className?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const arriving = useTabArrival(id, panel);
  useConsoleTabPage30(panel, group, id);
  usePlace31(panel, id);
  return (
    <div
      ref={panel}
      role="tabpanel"
      id={tabPanelId(group, id)}
      aria-labelledby={tabId(group, id)}
      data-lively={arriving ? 'arrive' : undefined}
      className={className}
    >
      {children}
    </div>
  );
}
