// alpha.30's low-memory lane (tests/perf/a30-lowmem.sh): hold GB gigabytes of random memory, which cannot be compressed,
// until killed, so this 16 GB Mac runs Drashti as an 8 GB one would (sc-run3-2's O47 method, 17 Dec).
import { randomFillSync } from 'node:crypto';

const gb = Number(process.env['GB'] ?? '8');
const held = [];
for (let i = 0; i < gb * 4; i++) held.push(randomFillSync(Buffer.allocUnsafe(256 * 1024 * 1024)));
console.log(`holding ${String(gb)} GB, pid ${String(process.pid)}`);
// Touched every second, so the system keeps it in memory or swaps it, never drops it.
setInterval(() => {
  for (const b of held) b[Math.floor(Math.random() * b.length)] ^= 1;
}, 1000);
