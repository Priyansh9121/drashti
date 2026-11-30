# Drashti: the setup weekend

**Date:**

This weekend Drashti 1.0.0-alpha.25 is set up on the mandir's two ProPresenter computers, ready for the first evenings beside ProPresenter, which stays installed and untouched. The audit records how each computer is set up today, the operators write down what only they know, and the setup-day checklist brings in the library, sets up the screens, the sound, the phones and the stream, and checks it all. This printout has six parts:

1. **This plan** ({{plan}}): what to bring, and the work in order.
2. **The setup-day checklist** ({{setup}}): tick each line, and fill in the "Write down" table at its end.
3. **The operators' setup checklist**, twice ({{ops1}} and {{ops2}}): one copy for each ProPresenter computer, for the operators to fill in.
4. **Keys at a glance** ({{keys}}): for the operators. Use this current card: F5 is Audio, F6 Messages, F7 Ticker and F12 Wallpaper; F4 and F8 do nothing.
5. **The alpha.25 quick sheet** ({{quick}}): what is new, on one page.
6. **What we found** ({{found}}): the final blank sheet, for observations and the next action.

## Before you leave home

1. **Copy the whole `weekend-setup` folder** onto a USB drive: the `installers` folder with the three 1.0.0-alpha.25 installers (the backup if the mandir's internet is slow; the drive holds this version only), the `audit` folder, the `opening-pack` folder (the mandir's own photo for the opening, and its sound if it has one: part 2's opening pack step; private, never uploaded), the placeholder deck and this PDF.
2. **Placeholder files of your own** on the drive, made up and never the mandir's: a few pictures, a short video with sound, a sound and a PDF of made-up words; and the Dropbox folder and its two links ready (part 2, section 2). Part 2 uses them in about twenty lines.
3. **Part 2's "Before the day"**: tick what can be done at home, such as the unlisted YouTube stream ready in YouTube Studio for the stream test.
4. **Bring**: two USB drives (one stays plugged in at the mandir for backups), this printout, `docs/parallel-run.md` sections 2, 3 and 11 on a phone or printed (part 2's install, library import and performance checks point there, and Drashti's own guides don't hold them), the mandir's darshan pictures for the wallpapers (part 2, section 4), a notebook, the operators' clicker and any MIDI controller, and an iPhone, an iPad and an Android phone for the phone tests. And the internet: a network cable from each Main to the mandir's router, and a phone with its hotspot set up (and its charger) as the spare. And the approver Gmail's inbox: whoever holds it must be able to open its emails on the day (a phone is enough).

## At the mandir, in this order

1. **The audit first**, on both ProPresenter computers. It only reads; ProPresenter can stay open.
   - **Mac:** open Terminal, type `cd ` (with a space), drag the USB drive's `audit` folder into the window, press Return, then run `bash audit-mac.sh --collect /Volumes/USBNAME` (the drive's name as it shows on the Desktop).
   - **PC:** open Windows PowerShell (not as administrator), go to the folder (for drive E: `cd E:\audit`), then run `powershell -NoProfile -ExecutionPolicy Bypass -File .\audit-windows.ps1 -Collect E:\`
   - Add `--no-media` (Mac) or `-NoMedia` (PC) if the drive is small.
   - Meanwhile the operators fill in part 3.
2. **Read each report's first lines**: the OS version and the processor.
   - The Mac needs macOS 13 or later and the PC 64-bit Windows 10 or 11. If either is older, stop and decide first. Never update a show computer's OS on the day.
   - The processor line says which Mac installer to use: **Apple** (M1 or later) or **Intel**. An Intel Mac is the first real test of the Intel installer: write down how it starts, and rehearse on it too (part 2, section 8).
3. **Part 2, the setup-day checklist**, from section 1 on. ProPresenter stays installed and untouched all day.
4. **Let each Main in** (part 2, sections 1 and 6), on its network cable: one Gmail per computer, the one the owner chooses for it, whose emails someone there can open. On the lock screen, **Request Access** with that Gmail; the approver opens the email's **Approve** link, leaves **Unlimited, until you revoke it**, chooses **Pro Mode and Simple Mode** (**Simple Mode only** is chosen at first: keep it only for a computer that runs a hall with one projector) and presses **Approve**; then **I Have a Token**, with the token that Gmail gets, and **Let This Computer In**. Write down whose Gmail let each in, and Pro or Simple, never the token. Check access online before the day: with a current kept answer it can reopen offline for up to 15 days; a disconnected computer does not hear a later revoke or mode change until it reconnects.
5. **Your own checks**, while installing (write down what you see):
   - **Mac:** downloaded in Safari, the first start says Drashti can't be opened: **Done**, then **System Settings**, **Privacy & Security**, **Open Anyway**, the password or Touch ID, and **Open Anyway** once more if macOS asks again. A copy from the USB drive usually opens without asking.
   - **PC:** "Windows protected your PC": **More info**, **Run anyway**.
   - **Help**, **Check for Updates…**, **Check now** on Main, and on the other computer if it is a Main too (on Windows press **Alt** for the menu): it names 1.0.0-alpha.25 and says **It is the newest.**
   - Drashti's flame in the Dock and Cmd+Tab, or in the taskbar, Alt+Tab and the Start menu.
   - If Drashti is in Simple Mode and this computer may use Pro, double-click **Pro Mode** at the top right to return to Pro (part 2, section 8).
   - **The presenter's iPhone and iPad**: section 5 of part 2.

## Never on the day

- Write a token, the stream key or a pairing code in the notebook.
- Stream to the mandir's public channel: use an unlisted test stream.
- Update a show computer's operating system.

## If something goes wrong

- **Drashti misbehaves: Help**, **Save Diagnostics**, **Today…** (a file on the Desktop; on Windows press **Alt** for the menu), and write down the time and what you did.
- **The screens must be right now:** quit Drashti and open ProPresenter. It takes under a minute.
- **Drashti will not install or start on a computer:** leave that computer as it was, with ProPresenter, and write down exactly what it said.

## Bring back

- **The USB drive with the audit folders** and the collected copies. These are raw and can hold licence details and personal data: keep the drive with you, and don't upload it anywhere.
- Photos of the filled-in checklists (parts 2 and 3) and the "Write down" table.
- Any diagnostics files, and your notes with times, including the final **What we found** sheet. Keep that sheet last in the printout.

## Back home, on the dev Mac

1. Copy the audit report folders and the collected copies into `~/Desktop/Drashti/migration-samples/`: outside the app folder, never into `app/`, git or GitHub.
2. Put photos of the checklists and the "Write down" table, your notes and any diagnostics files in `~/Desktop/Drashti/migration-samples/notes/`.
3. Paste the prompt for after the weekend (`weekend-setup/session-21-prompt.md`) into the agent, and ask Claude to look at the reports.
