import { useRef, type ReactNode } from 'react';
import { workingWords31 } from '../../motion/answers/work-light';
import { Words31 } from '../movement/Answers31';
import type { DataAttributes } from '../drawing/cx';
import { cx } from '../drawing/cx';
import type { Icon } from '../drawing/icons';
import { useArrival } from '../movement/motion';
import { useNoticeArrival31 } from './notice-arrival';
import { interfaceBody, leaveTransient } from '../movement/transient-motion';
import { AlertTriangle, CircleAlert, CircleCheck, Info, X } from '../drawing/icons';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

/*
 * Each tone fills its box and has a rail of its colour down the left (Session 26g): a warning is a
 * filled kesar rail with an icon and words, so the lamp's warm light, which is only ever a gradient
 * on a surface, is never taken for one.
 */
const tones: Record<NoticeTone, { box: string; icon: Icon; iconClass: string }> = {
  info: {
    box: 'border-line-strong border-l-accent bg-panel-2 text-fg',
    icon: Info,
    iconClass: 'text-accent',
  },
  success: {
    box: 'border-success/75 border-l-success bg-success-bg text-success-fg',
    icon: CircleCheck,
    iconClass: '',
  },
  warning: {
    box: 'border-warning/75 border-l-warning bg-warning-bg text-warning-fg',
    icon: AlertTriangle,
    iconClass: '',
  },
  danger: {
    box: 'border-danger/60 border-l-danger bg-danger-bg text-danger-fg',
    icon: CircleAlert,
    iconClass: '',
  },
};

/**
 * A message in the page: something to know (info), something done
 * (success), something to look at (warning) or something that failed
 * (danger). Warnings and failures are announced at once (role "alert").
 */
export function Notice({
  tone = 'info',
  title,
  children,
  actions,
  onDismiss,
  role,
  compact = false,
  className,
  ...data
}: {
  tone?: NoticeTone;
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  role?: 'alert' | 'status' | 'none';
  compact?: boolean;
  className?: string;
} & DataAttributes) {
  const ref = useRef<HTMLDivElement>(null);
  const body = interfaceBody();
  const arriving = useArrival(body && !body.matches('.output, .web') ? 'notice' : null);
  useNoticeArrival31(ref);
  const look = tones[tone];
  const IconShape = look.icon;
  const announce = role ?? (tone === 'warning' || tone === 'danger' ? 'alert' : 'status');
  return (
    <div
      ref={ref}
      role={announce === 'none' ? undefined : announce}
      data-motion={arriving}
      // On the phones' pages its words are 16 px, as every word there (app.css, body.web [data-notice]).
      data-notice
      data-tone={tone}
      className={cx(
        'flex items-start gap-2 rounded-md border border-l-4',
        compact ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm',
        look.box,
        className,
      )}
      {...data}
    >
      <IconShape
        size={compact ? 14 : 16}
        aria-hidden="true"
        className={cx('motionui-visual pointer-events-none mt-0.5 shrink-0', look.iconClass)}
      />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="motionui-visual pointer-events-none font-bold">{title}</p>}
        {children && (
          <div className="text-pretty break-words">
            {typeof children === 'string' && workingWords31(children) ? (
              <Words31>{children}</Words31>
            ) : (
              children
            )}
          </div>
        )}
        {actions && <div className="flex flex-wrap items-center gap-1.5 pt-0.5">{actions}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => {
            leaveTransient(ref.current, 'notice');
            onDismiss();
          }}
          // 24 × 24 at least (WCAG 2.5.8); on the phones' pages 44 (app.css). Pointed at, a tint of the notice's own
          // words (alpha.28 UI pass, audit/tools.md X8: black at 20 % was almost nothing on Black's looks, and a muddy
          // patch on the warning and danger fills).
          data-key31="quiet"
          className="-mt-1 -mr-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm hover:bg-[color-mix(in_oklab,currentColor_14%,transparent)]"
        >
          <X size={14} aria-hidden="true" className="motionui-visual pointer-events-none" />
        </button>
      )}
    </div>
  );
}
