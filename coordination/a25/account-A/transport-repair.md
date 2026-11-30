# Transport source snapshot and delivery repair — 2026-12-01 09:31:11 AEDT

Independent review observed a real local source inventory mismatch: moving motionpanels ref advanced during bundling. Four blocking paths were reviewed and corrected: immutable pinning and advertised-ref/hash verification before every commit; ownership includes staged/unstaged/untracked and both rename paths; all export privacy checks before history creation plus every outgoing commit; independent successful B-tree delivery cursor with exact immutable generations and atomic local pointer. No private exposure was established.

Eight isolated actual-Git regression tests PASS,0fail/0error,3.015s, no network or real-repo mutation. They cover the live-ref race, manifest mapping, staged B/unrelated paths, A-to-B rename, text normalization, deletion mirroring and retry after partial copy failure. Existing scanner configuration and pre-push guard unchanged. Source worktree refs remain owned by builders.

A public snapshot is usable only when SHA256 and ALL advertised refs equal source-refs.json. Refresh the source bundle after this repaired checkpoint if an earlier copy mismatched. Do not infer source certification from a moving ref.

The polling interval remains120seconds; source scanning/export waits for the one global heavy lock and resource guard. No claim of a fixed delivery latency during heavy work. Freeze Thu3Dec2026 19:00AEDT, publication timing unset; subagents allowed ifrequired, A10mainchats.
