import { useSheetDrag30 } from './sheet-drag';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { Button } from '../../ui/buttons/Button';
import { useFocusTrap } from '../../ui/dialogs/Dialog';
import { X } from '../../ui/drawing/icons';
import { Notice } from '../../ui/dialogs/Notice';
import { useTapNotice } from '../taps';

/*
 * A sheet over the remote for setting up the Drashti computer's things (Session 54, the phone as a full Drashti):
 * full screen on a phone and a tablet, its title and Close at the top, its body scrolling, the safe areas kept
 * (a phone's notch and rounded corners). The keyboard stays in it, Esc closes it, and the phone's own Back closes
 * it as it closes D1's viewer (an entry of its own in the page's history). A tap's refusal (Simple Mode's, say)
 * shows at its top, as the remote's does under it.
 */

/** Sheets open now, each with its own entry in the page's history. */
let entries = 0;
const sheetEntry = (state: unknown): boolean =>
  typeof state === 'object' && state !== null && 'drashtiSheet' in state;

/** While a sheet is open, the phone's own Back closes it, and the remote stays. */
export function useBackCloses(onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    entries += 1;
    history.pushState({ drashtiSheet: entries }, '');
    const onPop = (e: PopStateEvent) => {
      if (sheetEntry(e.state)) return;
      close.current();
    };
    addEventListener('popstate', onPop);
    return () => {
      removeEventListener('popstate', onPop);
      if (sheetEntry(history.state)) history.back();
    };
  }, []);
}

export function PhoneSheet({
  title,
  subtitle,
  onClose,
  testId,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  testId: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  const notice = useTapNotice((s) => s.text);
  const sheetDrag30 = useSheetDrag30(root, onClose);
  useFocusTrap(root, onClose);
  useBackCloses(onClose);
  return (
    <div
      ref={root}
      role="dialog"
      data-phone-sheet30=""
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="fixed inset-0 z-40 flex flex-col bg-ink focus:outline-none"
      data-testid={testId}
    >
      <header
        {...sheetDrag30}
        data-phone-sheet-handle30=""
        style={{ touchAction: 'none' }}
        className="flex shrink-0 items-center gap-2 border-b border-line bg-panel pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-2 pl-[max(0.75rem,env(safe-area-inset-left))]"
      >
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-base font-bold break-words text-fg">
            {title}
          </h2>
          {subtitle && <p className="text-base text-muted">{subtitle}</p>}
        </div>
        <Button size="lg" className="min-h-12" icon={X} data-testid={`${testId}-close`} onClick={onClose}>
          Close
        </Button>
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
        <div className="mx-auto max-w-3xl space-y-6">
          {notice && (
            <Notice
              tone="warning"
              data-testid={`${testId}-notice`}
              onDismiss={() => useTapNotice.setState({ text: null })}
            >
              {notice}
            </Notice>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
