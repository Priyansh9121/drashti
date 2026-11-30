# alpha.25 folderlist

QA25-FOLDERLIST-1/2: files and library rows dropped on a library folder use one child playlist, initially named after that folder. The folder’s persisted `settings.libraryPlaylistId` supplies stable identity across rename and restart. The first operation adopts an existing same-name normal child if present; otherwise it makes one. A transaction covers creation, association and all new rows. IDs already present, repeated within a drop, and originals resolving to the same playable converted copy are added only once.

The operator-only `playlists.addToFolder` request validates the folder and items; Simple Mode permits a real folder and its existing import kinds. Both modes accept drops and offer **Import files here…** and **Import a folder here…** by right-click or keyboard menu. The destination is captured before an import or picker starts. The child opens with added rows chosen, without taking anything live. Undo takes out only that operation’s new rows, retaining the reusable playlist. Duplicate-only delivery succeeds without another Undo step. Existing folder confirmation/deletion/restore behavior remains in use. Renaming a folder updates its associated child’s name and retains its ID.

Red commits: `38664d23b` (initial feature regressions), `ab75d9b11` (request validation/conversion coverage). Committed red unit proof: 20 failed/0 passed; own quiet local e2e: 2 failed/0 passed, Pro and Simple each at the missing-child assertion. No production edit preceded the red proof.

Final validation and CI evidence are below and in a25-folderlist-progress.md. No push or merge into phase1, new libraries, downloads, subagents, skipped tests, retries or longer timeouts.

CHANGELOG: Dropping or importing files into a library folder opens one playlist named after it; later drops add to that same playlist without repeated items, in Pro Mode and Simple Mode, with Undo.

## Implementation references

- `src/main/db/playlists.ts:883`: atomic add-to-folder, same-name child adoption, durable ID association, duplicate filtering. `:1374`: folder rename retains and renames the same child.
- `src/main/playlists/playlist-ipc.ts:213`: operator authority and checked destination/items. `src/main/simple-mode.ts`: bounded folder addition. `src/shared/ipc-policy.ts`: operator page alone gets the new method/channel.
- `src/renderer/src/playlists/playlist-store.ts:729`: opening, marking and Undo of newly added rows; `:757`: captured folder import destination. `src/renderer/src/playlists/PlaylistPanel.tsx:145`: file/folder menu imports; folder drops share that destination.
- Four regression unit files cover database semantics, IPC, Simple/authority boundaries and renderer import/Undo behavior. `tests/e2e/library-folder-playlist.spec.ts:21` runs the complete workflow in each mode with generated PDFs, audio and video.

Feature fix: `94b6e13e3`; final phase1 merge: `d330c49a525917f320aaf503c682c7e270ed046f` (contains phonepics-only phase1 update `74c3b3534`). Final locked checks: 36 files / 245 tests passed, all three typechecks, eslint, Prettier and build green; Unicode clean. Own quiet e2e: 2 passed / 0 failed / 0 retries (7.8 s).

## Final CI evidence

| System | Request | Run / e2e job | End-to-end | Selected units |
| --- | --- | --- | --- | --- |
| Windows | a25-folderlist-1130-103058-29765 | 46323825425 / 141541804580 | 59 passed, 0 failed, 0 flaky | 7 files / 84 passed |
| Mac | a25-folderlist-1130-103058-29757 | 46323789446 / 141541592521 | 59 passed, 0 failed, 0 flaky | 7 files / 84 passed |

No end-to-end skips or retries. All nine requested specs verified in each actual job log; the new Pro and Simple cases passed on each platform. Both full Ubuntu jobs passed 10,417 tests in 1,197 files, with 32 pre-existing skips (2 skipped files) and zero failures. Both secret scans passed. One request used per platform.

The CI wrapper commits have the frozen head as parent and exactly the same source tree (`cec8a9489b1c30b7a9dd4e6bccd6fe3bc107a088`). Raw job logs and `ci-manifest.json` are in `N/logs/a25-folderlist/`. The worktree is clean; no open questions. The alpha.25 lead does the review and merge. README/admin-guide claims were released to the lead at 10:29:31 for its planned appearance-document integration.

WINDOWS-GREEN s59-a25-folderlist d330c49a525917f320aaf503c682c7e270ed046f: Windows a25-folderlist-1130-103058-29765 e2e 59/0/0; Mac a25-folderlist-1130-103058-29757 59/0/0; Mac specs: tests/e2e/library-folder-playlist.spec.ts tests/e2e/library.spec.ts tests/e2e/playlists.spec.ts tests/e2e/library-import.spec.ts tests/e2e/import-link.spec.ts tests/e2e/playlist-rows.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts unit=src/main/db/library-folder-playlist.test.ts unit=src/main/playlists/library-folder-ipc.test.ts unit=src/main/library-folder-simple.test.ts unit=src/renderer/src/playlists/library-folder.test.ts unit=src/main/db/playlists.test.ts unit=src/main/simple-mode.test.ts unit=src/main/security/ipc-policy.test.ts
