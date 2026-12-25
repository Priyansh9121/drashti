import {
  answering31,
  ANSWERS31,
  dissolveWords31,
  notePress31,
  shake31,
  stopAnswers31,
  tickBox31,
} from './answers';
import { keyed31, rememberPress31 } from './press';

/*
 * What a window listens for, once, so that every field, tick box and search box in it answers (motion/answers/answers.ts):
 * none of them is asked to do anything itself. It only looks: no event is held up, stopped or changed. Keys are not
 * listened for: nothing moves for a press made on the keyboard.
 */

/** A press that asks for something to be done: what may be refused. */
const ASKS = "button[type='submit'], button[data-variant='primary'], button[data-variant='strong']";
const FIELDS = "input, textarea, select, [contenteditable='true']";
const WRONG = "[aria-invalid='true']";
/** What a dialog says of a press it refused: a danger notice, or a line of its own read out at once. */
const REFUSAL = "[role='alert']:not([data-notice]), [data-notice][data-tone='danger'], [data-field-error]";
const BUSY =
  "[aria-busy='true'], [data-working], button[type='submit']:disabled, button[data-variant='primary']:disabled";
/** A wrong code or link is known only once Drashti has asked: what is refused later than this is no answer to it. */
const REFUSED_WITHIN_MS = 12_000;
/** Long enough for what a press asks for at once to be drawn. */
const SAID_AGAIN_MS = 120;

/** Where a refusal of this press would be said: its dialog, its form, or the fields beside it. */
export function refusingPlace31(control: Element): HTMLElement | null {
  const place = control.closest<HTMLElement>("[role='dialog'], [role='alertdialog'], form");
  if (place) return place;
  let around = control.parentElement;
  for (let up = 0; up < 5 && around && around !== around.ownerDocument.body; up++) {
    if (around.querySelector(FIELDS)) return around;
    around = around.parentElement;
  }
  return null;
}

/**
 * Whether what is still said in a place answers the press just made there. Not while it is being asked, nor where the
 * press has opened something else (a question, say): what stands there then was said before.
 */
export const saidOfThis31 = (place: Element, holds: Element | null): boolean =>
  place.querySelector(BUSY) === null &&
  (holds === null || holds === holds.ownerDocument.body || place.contains(holds));

const nameOf = (button: Element) => `${button.getAttribute('aria-label') ?? ''} ${button.textContent}`;
/** A button that empties a search box: its ✕, Clear, Clear the search, Show all, or one that closes it. */
const CLEARS = /\b(?:clear|close|show all|reset)\b/iu;
/** Every search box: one of its kind, one in a search, or one that says so. */
export const SEARCHES31 = "input[type='search'], [role='search'] input, input[data-search]";

export function installAnswers31(doc: Document): () => void {
  const win = doc.defaultView ?? window;
  let watching: (() => void) | null = null;

  const refusalOf = (place: HTMLElement) => {
    watching?.();
    let ended = false;
    // Said already before this press: said again only if it is still there once the press is over.
    const before = place.querySelector(WRONG);
    const wordsBefore = place.querySelector(REFUSAL)?.textContent;
    const end = () => {
      if (ended) return;
      ended = true;
      watched.disconnect();
      win.clearTimeout(late);
      win.clearTimeout(again);
      doc.removeEventListener('input', end, true);
      if (watching === end) watching = null;
    };
    const refuse = () => {
      const wrong = place.querySelector<HTMLElement>(WRONG);
      const said = place.querySelector<HTMLElement>(REFUSAL);
      if (!wrong && !said) return;
      end();
      const dialog = said?.closest<HTMLElement>("[role='dialog'], [role='alertdialog']");
      // A field is told by itself; what no field is to blame for, by the whole dialog, or by its words alone where the
      // dialog holds what may never move.
      if (wrong) {
        // In sight first, or its red edge is drawn where the field stood (ui/refusal.ts).
        if (wrong.closest('[data-dialog-body]')) wrong.scrollIntoView({ block: 'nearest' });
        // A code's field is unseen over its boxes: they are what shakes (ui/numbers/CodeBoxes.tsx).
        shake31(wrong.closest<HTMLElement>('[data-code-row]') ?? wrong);
      } else if (!dialog || !shake31(dialog)) shake31(said ?? place);
    };
    const watched = new MutationObserver((records) => {
      if (!place.isConnected) end();
      const news = records.some(({ type, target, addedNodes }) => {
        const at = target instanceof win.Element ? target : target.parentElement;
        if (type === 'attributes') return at?.matches(WRONG) ?? false;
        if (at?.closest(REFUSAL)) return true;
        return [...addedNodes].some(
          (node) =>
            node instanceof win.Element &&
            (node.matches(`${WRONG}, ${REFUSAL}`) || node.querySelector(`${WRONG}, ${REFUSAL}`) !== null),
        );
      });
      if (news) refuse();
    });
    watched.observe(place, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-invalid'],
    });
    const late = win.setTimeout(end, REFUSED_WITHIN_MS);
    const again = win.setTimeout(() => {
      if (!saidOfThis31(place, doc.activeElement)) return;
      if (before && place.contains(before) && before.matches(WRONG)) refuse();
      else if (wordsBefore !== undefined && wordsBefore === place.querySelector(REFUSAL)?.textContent)
        refuse();
    }, SAID_AGAIN_MS);
    // Typed on: what is said from now is about the words, not the press.
    doc.addEventListener('input', end, true);
    watching = end;
  };

  /** What a search box holds now, to dissolve if this press has emptied it by the next frame. */
  const mayEmpty = (fields: Iterable<Element>) => {
    for (const field of fields) {
      if (!(field instanceof win.HTMLInputElement) || field.value === '') continue;
      const words = field.value;
      const scrolled = field.scrollLeft;
      win.requestAnimationFrame(() => {
        if (field.isConnected && field.value === '') dissolveWords31(field, words, scrolled);
      });
    }
  };

  /** The tick box pressed, as it was: a window that must ask first changes it only later. */
  let box: { field: HTMLInputElement; was: boolean; radio: HTMLInputElement | null } | null = null;
  const holds = (target: Element | null) => {
    // One that never changed (chosen already) is over with the next press on anything: kept until the next tick box, it
    // held the whole window it was in, which had gone.
    box = null;
    const field = target?.closest('input') ?? target?.closest('label')?.control;
    if (!(field instanceof win.HTMLInputElement) || !['checkbox', 'radio'].includes(field.type)) return;
    const others = field.name === '' ? [] : (field.form ?? doc).querySelectorAll('input[type=radio]:checked');
    const radio = [...others].find((one) => one instanceof win.HTMLInputElement && one.name === field.name);
    box = { field, was: field.checked, radio: radio instanceof win.HTMLInputElement ? radio : null };
  };
  const changed = (event: Event) => {
    const field = event.target;
    if (!(field instanceof win.HTMLInputElement) || !['checkbox', 'radio'].includes(field.type)) return;
    const mine = box?.field === field || (field.type === 'radio' && box?.radio) ? box : null;
    box = null;
    if (mine?.field !== field || mine.was !== field.checked) {
      tickBox31(field);
      if (mine?.radio && mine.radio !== field && !mine.radio.checked) tickBox31(mine.radio);
      return;
    }
    // Put back as it was until Drashti has saved it: it answers when it changes.
    const until = win.performance.now() + ANSWERS31.wait;
    const look = () => {
      if (field.checked !== mine.was) tickBox31(field);
      else if (field.isConnected && win.performance.now() < until) win.requestAnimationFrame(look);
    };
    win.requestAnimationFrame(look);
  };

  const pointerDown = (event: PointerEvent) => {
    const target = event.target instanceof win.Element ? event.target : null;
    const now = win.performance.now();
    notePress31(target, now);
    rememberPress31(target, now, event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined);
    watching?.();
    holds(target);
  };
  const noPress = (event: Event) => {
    // What a key opens stands there at once, and what it has done is said in words. And what a drop opens has to do with
    // where it was dropped: it grew out of the row that was dragged, across the window.
    keyed31(event.target instanceof win.Element ? event.target : null);
  };
  const click = (event: Event) => {
    // A key's press of a button, or of its form's, is a click too.
    if (!answering31(doc)) return;
    const target = event.target instanceof win.Element ? event.target : null;
    // A search box's own ✕, drawn by the browser.
    if (target?.matches(SEARCHES31)) mayEmpty([target]);
    const button = target?.closest('button');
    if (!button || button.closest('[data-show-control]')) return;
    void import('./arrows').then(({ arrowGoes }) => arrowGoes(button));
    if (button.matches(ASKS)) {
      const place = refusingPlace31(button);
      if (place && !watching) refusalOf(place);
    } else if (CLEARS.test(nameOf(button))) mayEmpty(doc.querySelectorAll(SEARCHES31));
  };
  /** The browser's own check of a form refused it. */
  const invalid = (event: Event) => {
    watching?.();
    if (event.target instanceof win.HTMLElement) shake31(event.target);
  };

  const quiet = { capture: true, passive: true };
  win.addEventListener('pointerdown', pointerDown, quiet);
  win.addEventListener('keydown', noPress, quiet);
  win.addEventListener('dragstart', noPress, quiet);
  win.addEventListener('click', click, quiet);
  doc.addEventListener('change', changed, quiet);
  doc.addEventListener('invalid', invalid, quiet);
  return () => {
    watching?.();
    win.removeEventListener('pointerdown', pointerDown, true);
    win.removeEventListener('keydown', noPress, true);
    win.removeEventListener('dragstart', noPress, true);
    win.removeEventListener('click', click, true);
    doc.removeEventListener('change', changed, true);
    doc.removeEventListener('invalid', invalid, true);
    stopAnswers31();
  };
}
