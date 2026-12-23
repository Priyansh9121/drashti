/** What a window has open, kept in its page's address: loaded again after its process died, it opens that (alpha.31). */
export function nowOpen(what: Record<string, string | null>): void {
  const query = new URLSearchParams(location.search);
  for (const [name, id] of Object.entries(what))
    if (id === null) query.delete(name);
    else query.set(name, id);
  history.replaceState(null, '', `?${query.toString()}`);
}
