/** Which animated timers new-shows.strict.ts asks (timer-shows.spec.ts reads it as it is loaded). */
process.env['A31_SHOWS'] ??=
  'dunes,feather,marigolds,valley,reef,mandir,garland,rangoli,diyas,circle,universes,fireflies,watch,chicks,lion,popcorn,elephant,race,penguins';
// The runner's A31_OUT is a file for figures; these keep their pictures in a folder beside it.
if (process.env['A31_OUT']?.endsWith('.jsonl'))
  process.env['A31_OUT'] = process.env['A31_OUT'].replace(/[^/]+$/u, 'shows');
