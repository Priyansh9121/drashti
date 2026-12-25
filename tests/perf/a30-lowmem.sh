#!/bin/sh
# alpha.30's low-memory lane: run the command given (the a30 budgets probe, A30_MODE=lowmem) while tests/perf/hold-mem.mjs
# holds GB (8) gigabytes, as an 8 GB Mac. The lead's guard (17 Dec, O47), at the test chat's own limit (8 GB free): free
# disk is read every 2 s, and under LIMIT_MB (8192) the holder and the run are both ended. The lowest free disk seen is
# said at the end.
LIMIT_MB=${LIMIT_MB:-8192}
here=$(cd "$(dirname "$0")" && pwd)
free_mb() { df -m "$HOME" | awk 'NR==2 {print $4}'; }
log=$(mktemp -t a30-holdmem)
GB=${GB:-8} node --max-old-space-size=256 "$here/hold-mem.mjs" > "$log" 2>&1 &
holder=$!
i=0
while [ $i -lt 120 ] && ! grep -q holding "$log"; do kill -0 $holder 2>/dev/null || break; sleep 1; i=$((i + 1)); done
echo "a30-lowmem: $(cat "$log"); free disk $(free_mb) MB; swap $(sysctl -n vm.swapusage)"
"$@" &
run=$!
lowest=$(free_mb)
while kill -0 $run 2>/dev/null; do
  f=$(free_mb)
  [ "$f" -lt "$lowest" ] && lowest=$f
  if [ "$f" -lt "$LIMIT_MB" ]; then
    echo "a30-lowmem GUARD: free disk $f MB < $LIMIT_MB MB at $(date +%T): holder and run ended"
    kill $holder 2>/dev/null
    pkill -P $run 2>/dev/null
    kill $run 2>/dev/null
    break
  fi
  sleep 2
done
wait $run
code=$?
kill $holder 2>/dev/null
wait $holder 2>/dev/null
rm -f "$log"
echo "a30-lowmem: exit $code; lowest free disk $lowest MB; swap $(sysctl -n vm.swapusage)"
exit $code
