Drashti setup kit - 1.0.0-alpha.25 (updated <KIT UPDATED DATE>).
Copy the whole checked kit folder onto a USB drive.

Install Drashti 1.0.0-alpha.25 (published <PUBLISHED DATE>). Update Main and its output
nodes the same evening, after a sabha, never on the day of one. Keep the previous presentation
program installed for the parallel run, and never update a show computer's operating system
on the day. Bring in files that need converting before a sabha.

<PENDING: alpha.25 freeze: retain only reviewed, merged and proven release words below.>
<PENDING: alpha.25 features: use final CHANGELOG; splitter-only is separate from Depth-all.>
<PENDING: Original Mac/HDMI sound check is deferred until after publication; no hardware fix claim.>
<PENDING: Depth/live appearances/White/UI/Go/Wi-Fi words require their own final proof and docs.>

New in alpha.24: live captions (Trial) keep to the chosen language's letters: with Gujarati chosen,
a word written in Devanagari shows in Gujarati letters and one in English letters is left out. They
never show a word on Drashti's own short list of offensive words or on the admin's (File, Live
Captions..., Words Left Out...), and a video's caption files leave those words out too. In Pro
Mode, Captions in (File, Live Captions...) or File, Caption Language translates live captions into
Gujarati, Hindi or English for the stream and, when chosen, the audience screens, a phrase at a
time; the stage screens keep the speaker's own words. It needs the translation pack (on the
alpha.22 release's page), and nobody checks the translation: have a reader who knows both languages
check a rehearsal first. With a Gujarati or Hindi IndicConformer model a phrase shows whole about
half a second after the speaker stops (not with Noisy hall). A new chat message from someone else
pops up for about 10 seconds above the bottom show controls, in Pro and Simple Mode, with no sound
and without taking the keyboard; it never shows on the screens, the phones or the stream. Picture
in Picture... previews the box over what the screens show before it goes up; with only a wallpaper
up, the wallpaper stays behind the box and Swap dissolves it, never black. Drop a PDF on the Sabha
flow panel (Pro Mode) to use it as the running order; it asks before replacing one. Find... right
after Delete... finds a wallpaper's picture at once, and a HEIC wallpaper not yet converted says
Convert picture. On a Mac, when System Settings shows Drashti on but macOS still asks for Screen
Recording, the camera or the microphone after an update, the admin guide's Already on, but Drashti
still asks says what to do. Save Diagnostics no longer blanks parts of ordinary words that hold a
short library name.
The Sabha flow's page moves with a mouse drag, and its Zoom takes a typed 25% to 400%.
macOS should keep Screen Recording, the camera and the microphone allowed across later
updates, once they are allowed again after this one.

New in alpha.23: Sabha flow, at the top of the left column, holds the sabha's running order:
Choose PDF... and pick it (a PDF with real text in it, as Word saves it); Drashti reads its
numbered items in English, Gujarati or Hindi, keeps its own copy and shows Now and Next up. Only
the operator moves it, and it never goes on the screens or the stream. Chat, under Messages, is
one group chat for this computer and its paired phones, kept for the day only and never on the
screens or the stream. Phones now show the sabha: a paired phone shows what is on the screens, the
Sabha flow and the chat, with nothing to press in Simple Mode; in Pro Mode it can also put up a
PowerPoint or a PDF from its playlist and step through it, Next stopping at its last slide. Phones
no longer play or change videos, pictures, sounds, timers or messages, zoom or set up the screens,
or send or receive files: bring files in on the computer. Companion and a Stream Deck move to OSC
control... (docs/api.md). Find missing media... brings back a picture deleted from Media instead
of removing it for good, and a wallpaper whose picture is missing says so on its tile, in
Wallpapers and under LIVE. The Undo line at the foot of the left column goes after a minute; Cmd+Z
(Ctrl+Z on Windows) still undoes. A hall screen on a slow computer is no longer reloaded again and
again: Screens says Keeps restarting, with Try again. On Windows, live captions with Standard or a
small Gujarati or Hindi model are ready about two to three times sooner on a four-processor PC. A
paused or waiting video that a screen cannot play gets a notice naming the file and the screen.
Import from a Link... downloads from YouTube with yt-dlp 2026.11.23. In a small window the slide
editor's ribbon folds to its group tabs and the Inspector sits behind a button.

New in alpha.22: live captions (Trial) can hear Gujarati and Hindi through a new, more accurate
recognizer that runs on the computer itself, from an offline model pack the admin imports (Help,
Caption and Translation Models...). The Gujarati and Hindi packs are separate files on the
alpha.22 release's page (with SHA256SUMS-packs.txt), never in the installers and not on this
drive. Their captions show one phrase at a time, which the operator can correct or take off; noise
and hum heard as short one-syllable words are not shown. Gujarati words in live captions are no
longer joined together. In Pro Mode a video can be cued: right-click it and choose Cue, and it
waits paused at its first frame without changing LIVE; Go then starts it on the hall's screens and
LIVE within a frame of the moment, and on the stream within one frame more. More tools is gone:
Lower Thirds, Show a Window, Show a Stream Link, Video inputs, Picture in Picture, QR code, the
MIDI controller and OSC control each have their own folding section in the LIVE column, and every
section there (Audio, Stage screen, Messages and Timers too) starts folded each time Drashti
starts and stays as you leave it until Drashti quits. Edit, Simple Mode Features... brings up to
three of Pro Mode's tools (Stage screen, Messages, Timers, Lower Thirds, Show a Window, Show a
Stream Link, Video inputs, Picture in Picture) into Simple Mode, each an on/off switch, none to
begin with; only Pro Mode can change the choice. A long stage message now wraps, stays centred and
gets smaller only as much as it must, so the whole message is always on the stage screen; the
stage message's box and words can be given their own colours in the Stage screen panel, and a
message from OSC or its Shown before shows them too. PDF pages, Crop page... shows only the part
of a page you choose (this page, every page, odd or even pages) on every screen and the stream;
Save a PDF copy keeps the whole page underneath. The open playlist's ... has Copy running order
(plain lines to paste in the group chat), and Print running order... and Save running order as
PDF... (Pro Mode). Print words... and Save words as PDF... (Pro Mode): right-click a presentation
in the library for a sheet of its words for the singers, with a kirtan's kavi and raag. Save
trimmed video (a playlist row's Trim) makes the trimmed part a new video in Media, with Show in
Media and Export.... Combine videos... (Pro Mode): choose two or more videos in Media, right-click
one and join them into one new video, with a dissolve, a fade through black or a cut between them;
the originals stay unchanged. The Lower Thirds studio previews a lower third over the hall's
wallpaper by default, or over what the screens show now (Live, refreshed about once a second), or
plain dark or light. Prepare translations (Edit slides..., Translate...) drafts the empty
Gujarati, Hindi and English translations on this computer once the admin imports the translation
model pack; a reader corrects and checks every draft before it can show. Pictures show sooner and
whole on the screens: after updating, start Drashti once before the sabha with nothing up and no
stream or recording, so it prepares the library's large pictures. While Drashti starts, the
corners of the LIVE picture stay exactly as they are: the graphics warm-up no longer tints them on
a computer with a graphics chip.

Stage (new in alpha.22): Stage starts off; turning it on with no screen set to Stage says "No
screen is set to Stage." with Set up Stage screen..., which opens Screens to pick a display; and
Stage preview, in the Stage screen panel (Pro Mode), shows the stage layout in a window on this
computer, without a third screen.

New in alpha.21: in the operator window the LIVE block (the picture, Back and Next, the levels)
stands still while what is under it scrolls, in Pro and Simple Mode, and the side columns at
their narrowest still show their headings and Back and Next whole; a notice stands at the foot
of the live column, never over its controls. Last 10 s is gone; a video's last 10 seconds still
turn amber. A paused video's row has no Paused badge: its Play button says so. Importing a
picture or a video is quick and never waits for the computer's answer about HEVC video. Edit
Video...'s Also add the clip to Media stands on its own line. On a busy computer Save as MP4...
and deck imports with PowerPoint or Keynote read each helper program's answer whole. A screen's
first picture of the show is whole. Windows and dialogs fit at their smallest size: titles wrap
instead of being cut, the QR code window's words show whole, the Lower Thirds studio's templates
have their names whole, and on a phone held sideways the remote has its own layout with the live
picture whole. A press from a phone, a controller or the operator window right after a video
goes up is no longer refused as if the show had moved on. Drashti checks more strictly that each
request comes from its own windows, and the admin guide says when Request Access works again
after Too many tries for now. Read Words from a Page... (Library, New...) brings a scanned
page's, a picture's or a PDF's Gujarati words into the words box, read on the computer with no
internet, to read over before Make slides. PDF pages, Make a slide... (Pro Mode, in the slide
editor) makes a slide from a PDF page, or from the part of it you drag a frame over, into the
open playlist or the library; PDF pages also has Extract pages..., Replace page..., Split... and
Hand-out... (waiting while on air or recording), and a PDF mark can come in with Next. Crop
picture is dragged with a frame, with no numbers to type. Edit slides..., Translate... shows a
translation written by hand on the screens chosen, once a named reader has checked it. A
recording on a full or failing disk stops with a notice while the stream goes on. Automatic
error reports are off until the access list's owner turns them on. Drashti keeps one log a day
for 30 days, every report names its computer, access entry, role, version and system, and Help,
Save Diagnostics saves Today..., Yesterday..., The Last 7 Days... or One Day.

New in alpha.20. How loud: above Audio under the live picture, in Pro and Simple Mode, Audio
(playlists and sounds) and Video (videos' sound) go from 0 to 100 %, each with a mute switch
(green Sound on, red Muted); the status bar says what is muted. A change never stops what plays,
the stream hears what the hall hears, and Drashti always starts with the sound on. Show a
Window..., Add a Video Input..., Picture in Picture... and QR code... moved to a new Tools menu
(and, since alpha.22, each to its own section under LIVE); the Library button shows only while
the library is shut, and files dropped with no playlist open ask for a new playlist or folder.
LIVE no longer goes black while a slow video starts. A video whose picture the computer can't
show (some cameras' HEVC, ProRes) no longer plays its sound over black: it comes off with a
notice, and is converted once the show is idle. A video's captions (SRT or WebVTT beside it, or
added through Captions...) can show on the audience screens and the stream (CC beside the time
bar). From a Link... asks for the folder and name before downloading, and saves a YouTube
video's captions beside it. A paired node can show the whole show to a second operator (Shared
show view in Main's Screens) and, if Main chooses, run the show controls or pause and play
media. Library, Export kirtan bundle... shares kirtans between libraries. With a graphics chip,
going live, recording, watching the stream or opening the Stream panel mid-show no longer holds
up the hall's screens; without one, a deck's own Wipe, Push, Cover and Uncover are smoother.
PowerPoint decks look closer to PowerPoint (table styles, first lines, Wheel and Random Bars).
Off until turned on: OSC control... (its own section under LIVE, Pro Mode) for a lighting or
sound console or Companion, and Send to other software (the stream's picture to other software
on the same computer: Syphon on a Mac, Spout on Windows). The access list's emailed Approve and
Reject links open on any phone or computer, signed in to Google or not, once its admin has
updated the list before the day (docs/access-setup.md, section 11). YouTube broadcasts can be
scheduled from Stream settings (Pro Mode) once the mandir's own free Google project is set up
(docs/youtube-setup.md). Screens: Adjust the picture... squares a projector's picture (zoom,
move, corners) and One wide picture... blends two to four projectors into one. Help > Drashti
Manual... tells every feature, searchable and printable. QR code... (its own section under LIVE)
saves the code as a PNG and an SVG with Download..., and can put a logo in its middle. Help >
Save Diagnostics also says how the computer draws: its graphics chip, its driver and the video
decoding it offers. Media information... (right-click a video or sound) says what a file holds;
videos above 4K or interlaced are converted by themselves; a long video or sound offers Resume
at where it stopped, and Media shows when each file last played. Playlists get Shuffle, Repeat
all, the total time and when it ends, Find, and M3U import and export. Help > Report a
Problem... (both modes, and on a node) sends the admin what went wrong, feature by feature, once
the access list's admin has pasted the new script (section 11). The time bar's ... (Pro Mode)
has A-B repeat, one frame back and on, and Snapshot. A video never leaves the hall black: one
this computer can't show, or that fails, comes off with its sound and a notice naming it and the
screen; the Wallpaper or a cover stays until its first frame. Appearances are easier on the
eyes, with 38 new ones in families, 28 that move gently (View > Appearance > Appearance...,
Moving: On / Off), search and favourites. Sound and picture... (right-click a video or sound,
Pro Mode) keeps a file's own Bass, Treble and Voice boost, and moves its sound or captions up to
2 s against its picture. Its Shape draws a video as its file says, or 16:9, 4:3, 1:1 or 21:9. A
slow video still loading gets 30 seconds before Drashti says it could not start in time; a
screen, LIVE or the sound that keeps failing on a video takes it off and is back at once, with a
notice. Show a Stream Link... (its own section under LIVE, Pro Mode) puts a live stream (HLS or
YouTube live) on the hall's screens with its sound; if it drops, its last picture stays while
Drashti reconnects, the Wallpaper after 20 s. Edit Video... (Pro Mode, a video's right-click
menu) trims, frames, colours, fades and speeds a video, chooses its sound track and lowers a
talk's noise, made ready while Drashti is idle for its next showing; it also gives a waveform,
suggested scene markers, a lighter playing copy and short clips. The original file never
changes.

On a Mac, saving the stream key, and the first go-live after each update, ask for the
computer's password to use its keychain: choose Always Allow. Drashti's Mac builds are signed
with its own free certificate in the previous release.
<PENDING: Reconcile alpha.25 signing and keychain wording against final checks.>

The full steps are in Help, Guides..., and this kit's alpha.25 quick sheet. The full list of
changes is in Help, Check for Updates... and on the release page:
https://github.com/Priyansh9121/drashti/releases/tag/v1.0.0-alpha.25
Leave live captions off unless a rehearsal on that computer went well.

The opening. When Drashti starts on a Main, the operator's screen shows two seconds of the
mandir's own photo, with no words (never the hall's screens, the stream or a phone), and the
pack's sound if it has one, played gently through that computer's own sound, never the show's
sound output. It waits, black, for Drashti's window to start underneath it, then plays
smoothly. Any key, click or tap ends it. It never plays straight after an update or a crash.
This drive's opening-pack folder is that private pack. Drashti uses only its photos/1.jpg and,
if one is added beside the photos folder, a sound.mp3, sound.m4a or sound.wav (10 MB at most);
an older pack's photos 2 to 8 and words.txt are left alone. A pack without its photo 1, or with
a sound Drashti can't play, says why and changes nothing. After installing alpha.25, load it on
each mandir computer that is a Main (a node never plays the opening): File, Opening..., Load
the opening pack..., and choose this drive's opening-pack folder. Then quit Drashti and start
it again to see the opening: the first start after the update doesn't play it. File,
Opening... also previews it, takes the photo or the sound out, and turns it off. With no pack
loaded, a Main's opening shows Drashti's built-in photo of Swamishri (photograph: BAPS), gently
zooming, with no words and no sound. Never copy the opening pack into app/, Git or GitHub.

Access. One Gmail per computer: each mandir computer is let in once, under the Gmail the owner
chooses for it; an operator's own computer is let in under the operator's own Gmail. Someone
must be able to read that Gmail's emails on the setup day. On Let this computer in, Request
Access; the owner opens the email's Approve link and approves it. Then I Have a Token, with the
one-time token emailed to that Gmail. Never write a token in the notebook or on this drive. A
node needs no Gmail: it runs while its Main is let in. With a kept answer Drashti opens at once,
online or offline, and works for up to 15 days from that answer without the internet; it says
so after about two minutes without an answer, and asks the list again when the network comes
back. A computer that is offline can't hear a later revoke or change of mode until it
reconnects: reconnect before the day, and keep a wired connection with a phone's hotspot as the
spare. Write down which Gmail let each computer in, never the token.

To hand the show to a volunteer, double-click Simple Mode at the top right; on a computer allowed
Pro, double-click Pro Mode there to leave Simple Mode (one click only says to double-click). A
computer allowed Simple Mode only can't switch to Pro itself. There are no roles, PINs or Lock.
Since alpha.23 a phone paired with a computer in Simple Mode shows what is on the screens, the
Sabha flow and the chat, with nothing to press; and no phone sends files: bring the night's files
in on the computer.

The keys. F1 Clear all; F2 the slide; F3 the background; F5 the sound; F6 messages; F7 the
ticker; F9 Oops; F12 the Wallpaper; B Black-out. F4, F8 and L do nothing now. Cmd+1 and Cmd+2
on a Mac (Ctrl+1 and Ctrl+2 on Windows) turn the Audience and Stage screens off and on. In
Simple Mode every button shows its key. Use this kit's key card, and throw away any older one.

What is on this drive
  Drashti-setup-weekend.pdf
<PENDING: Replace this with the final alpha.25 print-result.json total, all seven ranges and blanks;
wrap at 100 columns and match kit-swap-a25.sh page-map phrases exactly. No alpha.24 page count.>
  audit/                      the read-only audit kit
  installers/                 the three Drashti 1.0.0-alpha.25 installers and SHA256SUMS.txt
  opening-pack/               the mandir's opening pack (private): Drashti uses its
                              photos/1.jpg and, if one is added beside photos/, its sound.mp3,
                              sound.m4a or sound.wav; anything else in it is left alone; keep
                              it off app/, Git and GitHub
  session-21-prompt.md        for the agent, after the weekend
  Placeholder-deck-for-the-setup-test.pptx
                              made-up words only, for the import checks below

The installers (checked <CHECKED DATE>: each matches SHA256SUMS.txt and GitHub's own
checksum; both Mac apps are version 1.0.0-alpha.25, built for the processor their name says,
with their own FFmpeg, Deno, yt-dlp and captions engine, the guides with their <GUIDE PICTURES>
pictures.
<PENDING: Verify alpha.25 signing/notarisation and actual installer start checks before final
wording.>
The checked installers are:
  Drashti-mac-apple-silicon.dmg   <INSTALLER MB apple silicon> MB, a Mac with Apple M1 or later
  Drashti-mac-intel.dmg           <INSTALLER MB intel> MB, a Mac with an Intel processor
  Drashti-windows-setup.exe       <INSTALLER MB windows> MB, 64-bit Windows 10 or 11

They hold alpha.25 from release commit <RELEASE SHA>. These are the backup if the mandir's
internet is slow. On a Mac, a download may need System Settings, Privacy & Security, Open
Anyway on its first start (the disk image's window shows the steps); a copy from a USB drive
usually opens without that question. On Windows, if "Windows protected your PC" appears: More
info, Run anyway.

A computer already on an earlier 1.0.0-alpha: after the sabha, Help, Check for Updates... finds
1.0.0-alpha.25: <UPDATE MB apple silicon> MB on an Apple-silicon Mac, <UPDATE MB intel> MB on
an Intel Mac, <UPDATE MB windows> MB on Windows. On Windows press Alt for the menu; Windows
installs it when Drashti next quits, if "Install it when Drashti quits" is ticked. A Mac shows
the file: quit Drashti, open the zip and drag Drashti into Applications. If a computer doesn't
offer the update, install from installers/ after the sabha; its library stays. Output nodes
must run the same version as Main: update them the same evening (each node offers to). A phone
or tablet page left open reloads itself after an update that needs it. Check each computer's
access online before relying on it offline. Then load the opening pack (above), and quit and
start Drashti again.

A computer still on 1.0.0-alpha.0: end the stream and stop recording before quitting it,
because quitting while on air can leave it running unseen. Then install 1.0.0-alpha.25 from
installers/.

This drive holds only 1.0.0-alpha.25. If it won't install or start on a computer, leave that
computer as it was for the sabha and write down exactly what it said. Help, Save Diagnostics,
Today... records a problem: keep it with the private weekend notes, never in app/ or a CI log.

Placeholder-deck-for-the-setup-test.pptx: for the Keynote and PowerPoint check (setup-day
section 2). Made-up words only: 5 slides, slide 2 fades in, slide 3 is hidden, notes on slides
1, 2, 3 and 4. Expect 4 slides, a notice saying the hidden one is left out, and each slide with
its own note (none on the last); no report opens, and the log (Help, Save Diagnostics,
Today...) says how it came in. Since alpha.17 Drashti plays a PowerPoint deck's clicks itself,
on the Mac and the Windows PC alike, with or without PowerPoint and whatever File, Decks With
Their Animations on This Computer says: its slides show at once, and a press of Next on slide 2
fades in its words, as one click in PowerPoint does. If slide 2 says Preparing instead, or a
notice names a slide, write down its words.

It is also for the Dropbox check (setup-day section 2; admin guide section 14): put it in a
Dropbox folder of your own with the rest of what the checklist puts there, placeholder files
only (made up, never the mandir's): a short MP4 you made yourself, a PDF of made-up words and a
few made-up pictures, some of them in a folder inside it. Share the deck and the folder, and
paste each link into File, Import from a Link... with a throwaway playlist open (+ New), then
press Download (its window shows the name and where it saves): it comes into that playlist.
Write down each notice's words.

Bring back the audit folders, the filled-in checklists, the findings sheet, notes with times
and any diagnostics. The audit copies may hold real mandir material: back home they go in
~/Desktop/Drashti/migration-samples/, never app/, Git or GitHub. Never put a token, stream key,
pairing code, private key or signing password on the printout or this drive.
