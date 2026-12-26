import { HumanDate30 } from '../ui/numbers/HumanDate';
import { useEffect, useState } from 'react';
import type { CalendarDay, CalendarInfo } from '../../../shared/calendar/calendar';
import { CALENDAR_LANGS, festivalsLine, samvatLine } from '../../../shared/calendar/calendar';
import { importWithDialog } from '../library/import/import-store';
import { useEngine } from '../engine/engine-store';
import { Button } from '../ui/buttons/Button';
import { ConfirmDialog, Dialog } from '../ui/dialogs/Dialog';
import { Import, Trash2 } from '../ui/drawing/icons';
import { SectionTitle } from '../ui/panels/Panel';
import { LineFigure } from '../ui/drawing/LineFigure';
import { EmptyState } from '../ui/panels/States';
import { connectCalendar, openCalendar, useCalendar } from './calendar-store';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { ownNames } from '../ui/own-names';

/*
 * The Calendar dialog (Pro Mode; Timers › Calendar): today's Samvat date and
 * tithi in both languages, the loaded calendars with their dates, Load a
 * calendar…, and Remove. Drashti computes no tithi: it shows what the
 * calendars give, and nothing for a date they do not.
 */

/** Today's entry in Gujarati and English, with festivals. */
export function TodayLines({ day }: { day: CalendarDay }) {
  return (
    <div className="space-y-1" data-testid="calendar-today">
      {CALENDAR_LANGS.map((lang) => {
        const festivals = festivalsLine(day, lang);
        return (
          <p key={lang} lang={lang} className="text-sm">
            {ownNames(samvatLine(day, lang))}
            {festivals && (
              <strong className="text-warning-fg">
                {' '}
                · <bdi>{festivals}</bdi>
              </strong>
            )}
          </p>
        );
      })}
    </div>
  );
}

function CalendarRow({ c, onRemove }: { c: CalendarInfo; onRemove: () => void }) {
  return (
    <tr data-testid="calendar-row" className="border-t border-line">
      <td className="own-name py-1.5 pr-3 font-medium wrap-anywhere">{c.name}</td>
      <td className="py-1.5 pr-3 whitespace-nowrap text-muted tabular-nums">
        <HumanDate30 value={c.firstDate} /> to <HumanDate30 value={c.lastDate} />
      </td>
      <td className="py-1.5 pr-3 text-right text-muted tabular-nums">{c.dayCount.toLocaleString('en')}</td>
      <td className="py-1.5 text-right">
        <Button variant="ghost" size="sm" icon={Trash2} onClick={onRemove} aria-label={`Remove ${c.name}`}>
          Remove
        </Button>
      </td>
    </tr>
  );
}

export function CalendarDialog() {
  const open = useCalendar((s) => s.open);
  const view = useCalendar((s) => s.view);
  // The screens' entry: the same as the dialog's, from the engine.
  const today = useEngine((s) => s.state?.calendar ?? null);
  const [removing, setRemoving] = useState<CalendarInfo | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (open) connectCalendar();
  }, [open]);
  if (!open) return null;
  const close = () => {
    openCalendar(false);
    setProblem(null);
  };
  const calendars = view?.calendars ?? [];
  const load = (
    <Button
      variant={calendars.length > 0 ? 'secondary' : 'primary'}
      icon={Import}
      data-testid="load-calendar"
      onClick={() => void importWithDialog('files')}
    >
      Load a calendar…
    </Button>
  );
  return (
    <Dialog
      title="Calendar"
      subtitle="The tithi and festivals of each date, from the mandir’s own calendar."
      onClose={close}
      closeLabel="Close the calendar"
      size="lg"
      testId="calendar-dialog"
      headerActions={calendars.length > 0 && load}
    >
      <div className="space-y-5">
        {calendars.length > 0 ? (
          <>
            <section className="space-y-2" aria-labelledby="calendar-today-title">
              <SectionTitle id="calendar-today-title">Today</SectionTitle>
              {today ? (
                <TodayLines day={today} />
              ) : (
                <p className="text-sm text-muted" data-testid="calendar-no-today">
                  No loaded calendar gives today’s date, so nothing shows for it.
                </p>
              )}
            </section>
            <section className="space-y-2" aria-labelledby="calendar-list-title">
              <SectionTitle id="calendar-list-title">Loaded calendars</SectionTitle>
              <table className="w-full text-sm" data-testid="calendar-table">
                <thead>
                  {/* Each heading on its column's words: the cells' own pr-3 (alpha.27, ui-flows12: "Days" stood 12 px
                    right of its numbers). */}
                  <tr className="text-left text-xs text-muted">
                    <th className="pr-3 pb-1 font-medium">Name</th>
                    <th className="pr-3 pb-1 font-medium">Dates</th>
                    <th className="pr-3 pb-1 text-right font-medium">Days</th>
                    <th className="pb-1">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {calendars.map((c) => (
                    <CalendarRow key={c.id} c={c} onRemove={() => setRemoving(c)} />
                  ))}
                </tbody>
              </table>
            </section>
          </>
        ) : (
          <EmptyState figure={<LineFigure name="calendar" />} title="No calendars yet" first action={load}>
            Load the calendar file that BAPS or the mandir has authorised, or drag it onto the library.
          </EmptyState>
        )}
        {problem && (
          <p role="alert" className="text-sm text-danger-fg">
            {problem}
          </p>
        )}
        <MoreAbout label="Where it shows">
          <p>In Drashti’s own window: point at the date at the top.</p>
          <p>On a stage screen whose layout has a Samvat box, or a clock box with the date.</p>
          <p>On the hall’s screens, in a message with a Samvat field.</p>
          <p>Drashti works out no tithi itself: it shows what the calendar gives for each date.</p>
        </MoreAbout>
      </div>
      {removing && (
        <ConfirmDialog
          title={`Remove “${removing.name}”?`}
          confirmLabel="Remove"
          forGood
          testId="calendar-remove-confirm"
          onConfirm={() => {
            void window.drashti.calendar.remove(removing.id).then((r) => {
              setRemoving(null);
              setProblem(r.ok ? null : r.message);
            });
          }}
          onCancel={() => setRemoving(null)}
        >
          Its dates show nothing until a calendar that gives them is loaded. Loading the file again brings it
          back.
        </ConfirmDialog>
      )}
    </Dialog>
  );
}
