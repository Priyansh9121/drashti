# Downloading and opening it the first time

> Drashti is built independently for use at a BAPS mandir. It is not an official BAPS product.

This was part of the README, and moved here word for word. [Every page](../README.md).

## What Drashti is

Drashti (v1.0, package `drashti`) is a presentation app for BAPS mandirs. It runs on the mandir's Mac and Windows PC, on the same machines and screens as the old presentation program.

One operator computer, a Mac or a Windows PC, drives the hall's screens, the stage screens, a live stream and its recording, phones and tablets on the local network, and output nodes (other computers whose screens show what Main shows). Drashti is free, and uses nothing paid.

Stack: Electron 44, React 19, TypeScript 6 (strict), Zustand, Tailwind 4, SQLite (better-sqlite3), Vitest, Playwright, electron-builder and pnpm 12.

The plan is in `PLAN.md` at the workspace root, outside this repository.

## Download Drashti

Install Drashti from its newest release on [GitHub Releases](https://github.com/Priyansh9121/drashti/releases/latest). Drashti is free. Each computer has one link, and it always gives the newest release (Session 18):

| Computer                               | Download                                                                                       |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A Mac with Apple silicon (M1 or later) | https://github.com/Priyansh9121/drashti/releases/latest/download/Drashti-mac-apple-silicon.dmg |
| A Mac with an Intel processor          | https://github.com/Priyansh9121/drashti/releases/latest/download/Drashti-mac-intel.dmg         |
| A Windows 10 or 11 PC (64-bit)         | https://github.com/Priyansh9121/drashti/releases/latest/download/Drashti-windows-setup.exe     |

**Which Mac?** Apple menu, **About This Mac**: a **Chip** line (Apple M1, M2, M3 or later) means Apple silicon; a **Processor** line naming Intel means an Intel Mac. Drashti needs macOS 13 or later.

**Opening Drashti the first time, once on each computer** (Session 50). Since alpha.24 the Mac apps are signed with Drashti's own free certificate, "Drashti Code Signing", but not notarised: that needs a paid Apple Developer ID, so macOS cannot check who made Drashti and still asks once, before the first open. The Windows installer is not signed (that needs a paid certificate too), and Drashti uses nothing paid.

- **On a Mac**, open the `.dmg`: its window shows the two steps as a picture (see "[Releases, signing and updates](releases.md#releases-signing-and-updates)"). First, drag Drashti onto Applications. Then open it from Applications: the first time, macOS says Drashti can't be opened, as it could not verify it; press **Done**, then in **System Settings › Privacy & Security** press **Open Anyway** by the message about Drashti, and confirm. **Open Anyway** is there only after that first try to open it. For whoever looks after Drashti, one line in Terminal does the same, once Drashti is in Applications: `xattr -dr com.apple.quarantine /Applications/Drashti.app` (it takes away the mark macOS gives a download, so Drashti opens at once).
- **On Windows**, open the installer (if the browser says it is not commonly downloaded, keep it); at "Windows protected your PC" press **More info**, then **Run anyway**.

The steps for the volunteers are in [`docs/parallel-run.md`](../parallel-run.md) (section 2), for the admins in [`docs/admin-guide.md`](../admin-guide.md) (section 2).

**Only on a computer let in.** From 1.0.0-alpha.13 Drashti then opens, at every start, only once the access list says this computer is let in: before anything else (its library, the screens, the stream, the phones, the nodes) it checks, and a computer not let in, or still checking after a second, gets the lock window, with **Request Access** and **I Have a Token** (see "[Access by Gmail](access.md#access-by-gmail)"); it needs the internet for it. Since 1.0.0-alpha.14, within 15 days of an answer that let it in, it opens at once, online or not, and asks the list in the background.

The links work: the first release was published on 9 Oct 2026 (by hand, from the Release workflow: "[Releases, signing and updates](releases.md#releases-signing-and-updates)"), and every release after it carries the same names. A release's files, with `SHA256SUMS.txt` to check a download by hand, are at https://github.com/Priyansh9121/drashti/releases/latest. Its two Mac `.zip` files are what Drashti's own update installs: nobody needs to download them.

**Large pictures after updating to alpha.22.** Start Drashti once before the sabha, with nothing on the screens and no stream or recording running. It prepares the older library's large pictures for the connected screens. The originals stay as they were; while an older picture is still being prepared, Drashti uses its original. New large pictures finish this preparation before their import says ready. If a larger projector is added later, give Drashti another quiet moment before the sabha.

**The operator window** has one arrangement, Console, since alpha.30, and 74 colours since alpha.31 (**View › Appearance…**). Since alpha.29 it has no status bar: the screens' count is a pill before **Screens** in the top bar, the calendar is the top bar's date, **No access list** is last of the top bar's states, the sound is the **Sound** button on LIVE's levels, **Help** is at the end of the bar of show controls (before **Black-out**), the version is in **Help › About Drashti**, and every other line is a status card at the foot of the right column. Rest the mouse on the count or the Sound button for the whole sentence; a screen reader reads it too.

## Guides

- [The Drashti Manual](../manual/start.md): short steps for every part of the window, also under **Help › Drashti Manual…**
- [Setting up YouTube scheduling](../youtube-setup.md): the one-time free Google project, with no billing account.
- [The operator's guide](../operator-guide.md): a sabha in Pro Mode, from switching on to switching off.
- [The presenter's guide](../presenter-guide.md): a phone, tablet or laptop as a presenter's remote or the stage's display.
- [The admin's guide](../admin-guide.md): setting Drashti up and looking after it.
- [The setup day](../setup-day.md): the setup day's checklist, from the audit to the fallback drill, and what to write down.
- [The parallel run](../parallel-run.md): the volunteers' guide to trying Drashti at the mandir, with the key card.
- [The Windows checks](../windows-checks.md): what to check on the mandir's Windows PC.
- [Setting up the access list](../access-setup.md): the owner's steps, once, to make the list of Gmails Drashti opens for, in their own Google account (Session 54; see "[Access by Gmail](access.md#access-by-gmail)").

The operator's, presenter's, admin's and setup day's guides are inside Drashti too, without the internet: **Help › Guides…** (Simple Mode shows the operator's and the presenter's). `tests/rules/guides/guide.test.ts` keeps this list whole, and keeps the key card and the operator's guide true to the keys both ways.

**The Drashti Manual** (since alpha.20, x37: the owner's "A, new Manual"): **Help › Drashti Manual…**, the first item under Help in both modes, tells every part of the window, a chapter each (`docs/manual/`, the order and titles in `src/shared/help/manual.ts`), every feature the same way: what it is, when you would use it, and how, in short numbered steps, with a picture. It is searchable; each panel's **?** (shown while **Help** is on, since alpha.24; its switch at the end of the bar of show controls since alpha.29) keeps its short help in the panel, and **Open the manual** there opens the chapter at that feature, and **Print…** and **Save as PDF…** print the whole manual, each chapter from a new page, from a hidden, sandboxed window that loads nothing but the page and its pictures (`src/main/guides/manual-print.ts`), and never while the show is live: while anything is up, or the stream is on air or recording, they wait, saying so, and the main process refuses them then too (`manualPrintWaits` in `src/shared/help/manual.ts`, as the work that waits for an idle show asks). `src/main/guides/manual.test.ts` keeps every chapter and feature in that shape, every picture one the guides' folder has or the picture run makes (`manual-*.png`), and every panel's chapter there; the keys, words and packing rules cover its chapters as they do the guides. **Help › Keyboard Shortcuts…** opens the keys sheet in both modes; Simple Mode’s lists only its working keys. **Seeing the keys** names **Alt** (**⌥** on a Mac): hold it to see the buttons’ keys with Help off, then let go before pressing one. Space presses a button reached with Tab; on show controls, the sound levels’ mute switches, the Simple/Pro switch and clicked buttons, Space stays Next. Every window's keys are in the manual's Keys chapter, in a column for Windows, a Mac with Apple silicon and a Mac with Intel; the keys sheet's foot says what this computer's F-keys need (a Mac's fn and Touch Bar, a Windows laptop's Fn Lock).

## Status

Drashti is in alpha: each release is `1.0.0-alpha.` and a number. Phase 0 (foundations) is in place, and Phase 1 has started.

- The newest release, its installers and its notes: https://github.com/Priyansh9121/drashti/releases/latest.
- What each release changed, newest first: [CHANGELOG.md](../../CHANGELOG.md).
- What is built, part by part, with the session or release that built it: [docs/history.md](../history.md). Until 26 Nov 2026 this list was here; it moved there whole.
