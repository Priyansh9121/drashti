// For tools/measure: a greedy estimate of how print.cjs's Chromium pages one part (A4 at 96 px an inch, its top and
// bottom margins 48 and 59 px: 1015.5 px of words a page). What Chromium keeps whole (a list item, a table not .long,
// .keep, a figure) is one unit; a heading, or a paragraph that leads into a list or table, goes on with what follows.
// A unit taller than a page breaks inside. It prints the pages, how full the last one is, and each paragraph's lines.
(() => {
  const PAGE = 1122.52 - 48 - 59;
  const LINE = 19.6;
  const sec = document.querySelector('section');
  const units = [];
  const walk = (el) => {
    for (const c of el.children) {
      if (c.matches('li, table.md:not(.long), .keep, figure, tr, h1, h2, h3, p, hr, .writeline, .banner')) units.push(c);
      else walk(c);
    }
  };
  walk(sec);
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY }; };
  const keepsNext = (e) => /^H[1-3]$/.test(e.tagName) || e.classList.contains('keep-next');
  let pages = 1;
  let start = box(units[0]).top;
  const breaks = [];
  for (let i = 0; i < units.length; i++) {
    const b = box(units[i]);
    if (b.bottom - start <= PAGE) continue;
    let j = i;
    // a list's first item stays with the paragraph before it; headings and lead-ins stay with what follows
    while (j > 0 && (keepsNext(units[j - 1]) || (units[j].tagName === 'LI' && !units[j].previousElementSibling && keepsNext(units[j - 1])))
      && box(units[j - 1]).top > start) j--;
    start = box(units[j]).top;
    pages++;
    breaks.push((units[j].textContent || '').trim().slice(0, 40));
    while (b.bottom - start > PAGE) { start += PAGE; pages++; breaks.push('(inside) ' + (units[i].textContent || '').trim().slice(0, 30)); }
  }
  const last = box(units[units.length - 1]);
  const used = last.bottom - start;
  const paras = units.filter((u) => u.tagName === 'P' || u.tagName === 'H1').map((u) => {
    const r = u.getBoundingClientRect();
    return `${u.tagName === 'H1' ? 'h1' : 'p'} ${Math.round(r.height / (u.tagName === 'H1' ? 30.66 : LINE))}`;
  });
  return JSON.stringify({ pages, last_page_used_px: Math.round(used), last_page_free_px: Math.round(PAGE - used),
    last_page_free_lines: +((PAGE - used) / LINE).toFixed(1), total_px: Math.round(last.bottom - box(units[0]).top),
    breaks_before: breaks, blocks: paras.length <= 20 ? paras : `${paras.length} paragraphs` });
})()
