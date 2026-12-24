const SAID = '[role="alert"], [data-field-error31]';

/**
 * A press in a dialog's foot may be refused, and why is said in its body, which scrolls: under the fold, Save seemed to
 * do nothing (alpha.31). What is said next is brought into sight, and a field to blame takes the keyboard: a screen
 * reader then says what is wrong with it. Until something is typed: from then on it is about the words, not the press.
 */
export function refusalInSight31(body: HTMLElement): MutationObserver {
  const before = new Map([...body.querySelectorAll(SAID)].map((el) => [el, el.textContent]));
  const watched = new MutationObserver(() => {
    const said = [...body.querySelectorAll(SAID)].find((el) => before.get(el) !== el.textContent);
    if (!said) return;
    watched.disconnect();
    if (said.id !== '')
      body.querySelector<HTMLElement>(`[aria-describedby~="${CSS.escape(said.id)}"]`)?.focus();
    said.scrollIntoView({ block: 'nearest' });
  });
  watched.observe(body, { childList: true, subtree: true, characterData: true });
  body.addEventListener('input', () => watched.disconnect(), { once: true });
  return watched;
}
