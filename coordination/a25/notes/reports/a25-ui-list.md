# alpha.25 UI list (lead 2), started Fri 27 Nov 2026 ~17:5x AEDT

Items found by alpha.24's UI reviews and hands-on checks, left for alpha.25. Each needs the owner's word where it
changes show behaviour or moves features.

## Owner decisions needed
1. **Space on a focused button** (the release lead, 27 Nov 17:5x). Today Space = Next even while a button has focus. So
   Space on a focused "What is this?" runs Next instead of opening it (Enter opens it). Two designs:
   - A: Space presses the focused button (like any web page). Risk: Chromium keeps focus on a button clicked with the
     mouse, so Space would press Black-out, Clear all or Oops again instead of Next.
   - B (safer): Space presses a button only when the KEYBOARD put the focus there (:focus-visible); otherwise Space = Next.
   It changes show behaviour, so it is the owner's call.
2. **Depth for every appearance**, not only "Follow the computer" (QA24-DEPTH-SCOPE kept Follow-only for alpha.24).
3. **A Simple Mode keys sheet** (QA24-SIMPLE-KEYS: keep for alpha.24).
4. **What counts as "Live" in the top bar**: today, as before the redesign, a lower third, message, ticker or audio alone
   says "Off · Nothing live" (livesay kept the old badge's rule: slide, background, PiP).
5. **The access warning's countdown in sight**: the status bar shows "⚠ No access list"; the days left are only in its
   tooltip (the owner's own words are too long for the version's room).

## Layout and motion
6. Hold the "?" rooms so Help-on moves nothing at all: the top bar's Stream/Phones/Announcements, the left column's New
   playlist and Wallpapers' Import, the open playlist's header buttons (accepted as a known note in alpha.24).
7. The bottom bar's kept clear slots look gappy at 1280 (no show control moves; a better spacing that keeps 0 px).
8. Lively: switching motion within 0.45 s of opening a section replays its arrival; sections below a fold glide when a
   show control sits higher in the column (never past one).
9. A Help menu item exists (helpmenu); the Appearance window's Follow preview still draws plain, not Depth.
10. Dark Depth: a pill on a section row steps only 1.06:1 at rest / 1.00:1 pressed; LIVE's 4 px ring is 1.2:1 alone.
11. Base: a "?" at the live scroller's edge, or the status bar's "?" at 1410x900, has its 2 px focus ring partly cut.
12. The fold copy: canvases (level meters, QR) draw blank in the copy for ~0.2 s.

## The v1 directions (each moves features, so the owner's yes first)
13. An icon rail with one tool drawer; a Prepare/Run pair of rooms (Simple Mode becomes Run); a type-to-act command line
    (Ctrl/Cmd+K). Page: N/reports/ui-directions/compare-v1-moving-features.html.

## Pictures
14. The manual's operator pictures (docs/screenshots, access-offline.png and others) show the old look; a picture round
    needs the owner's yes.
15. look-depth.spec's overCorners: pointer-events:none boxes and LIVE's 3 px row slivers are not sampled (copylook's
    review SHOULD-2; it now samples three points per corner). Make it see those too.
16. hdrwrap's icon-only titles (OpenPlaylist.tsx:1113/:1123) should begin with the button's name, per uitop's rule
    ("From a Link… — …", "Add files… — …"); playlist-head.spec.ts:149/:155 reads the present titles, so change both.
17. The status bar's own items shift when its text changes: sound and Help move ~163 px as "Stage off" comes and goes
    (base does the same; screensaid's hands-on). Hold the status bar's slots so its controls never move.
    (Item 1's Space case also covers the screens line's X and "Set up Stage screen…": Space runs Next there too.)
18. Focus lands on BODY after Esc closes the screens line's dialog (base does the same; screensaid's review). Return
    focus to what opened it.
19. Depth's column corner ring: draw it UNDER the content (::before, z-index -1) instead of over it (::after, z-index
    100), the uilook re-review's SHOULD-1 (layers). copylook's layer probe: flat looks 6 layers, the ::after ring 7 (one
    extra column-sized layer when a column holds something composited, e.g. a playing video), the ::before ring 6. Tried
    in alpha.24 and reverted: under the content, the Library sheet and the Undo line square the left column's corners,
    and rounding them did not line the sheet's curve up with the ring's (2 of 3 points still covered). Needs its own round.

## From the joined-tree hands-on (dd6aa04c7, 27 Nov night; reports N/reports/a24-joined-<area>-handson.md)
20. (help, S2 BASE) Help on, Pro, 1410x900: opening Stream's, LIVE's or the status bar's "?" card moves Back, Next,
    Oops and the live picture down 110 / 362 px, or lifts the bottom bar 171 px (alpha.23: +139 / +391 px). The cards sit
    in the window's flow (WhatIsThis.tsx; LayerBar.tsx puts the bar's card above the bar). Draw them over, not in, the flow.
21. (help, S3 NEW) At 1024x645, Help on wraps the Slides column's heading: its menu drops a row and every slide row moves
    36 px down (Middle.tsx:144 useWhatIsThis('slides') without keepRoom; :197 flex-wrap). Belongs with item 6.
22. (help, S3) The bar's "?" card moves the quick pin 171 px (1024) / 151 px (1410) (base not measured).
23. (help, S3 NEW) With a "?" card open and focus on its Got it, Help › Show Help off leaves focus on BODY (show keys
    still work). Return focus as item 18.
24. (help, S3 NEW) The keys sheet doesn't mention the Option/Alt hold (only WINDOW_KEYS window-keys.ts:96-99, the tooltip
    and the manual).
25. (help, S3 BASE) Gallery.tsx:294 is hard-coded "⌘⇧S" (Diagnostics only); keyplat's keyText would make it adapt.
26. (help, S3 BASE) At 1024x645 Stage's "?" card opens with its top under the header (-23 px; alpha.23 8 px, also under
    the header): its first lines are cut until scrolled.
27. (show, S1 BASE) LIVE's own rows push the show controls. The cue strip comes in above LIVE's picture and pushes the
    picture, Next, Back and Oops down 66 px, and Go brings them back. The zoom row pushes Next and Back down 36 px when a
    picture or video background goes up (Pro and Simple). The time bars push the sections under LIVE down 72-108 px.
    alpha.23 gives the same 66/36/72-108 px. To see it, cue a video with a slide up, or put up a picture background or
    audio. In code: LivePreview.tsx, where VideoCueStrip sits above live-preview. Hold the rooms, or draw the rows
    over the column.
28. (show, S3 BASE) A lit Black-out or Wallpaper brightens (brightness(1.1)) while pointed at (LayerBar.tsx:90
    hover:brightness-110). Show controls never change look on hover.
29. (show, S3 BASE) will-change: transform stays on panel-kind-keeper at rest, in every motion setting.
30. (show, S3 BASE) The Announcements button eases its colours over 120 ms when an announcement arrives (a colour, not
    transform/opacity).
31. (show, S3 BASE) One 404 "Failed to load resource" in the operator window per show launch.
32. (show, S3 BASE) After a clear, the badge says Off but its words say "Live: … (cleared)".
33. (looks, S2 BASE) Wallpaper and Black-out, when off, are an edge with no fill (LayerBar.tsx:84 border-layer-edge
    bg-transparent): the edge is 1.49:1 (Depth dark), 1.17:1 (Depth light), 1.35:1 (Black, White; alpha.23 1.35:1). Their
    words and icon still say what they are. Raise the edge to 3:1.
34. (looks, S2 BASE) Targets under 24 px, all as in alpha.23: screens-summary (131x20) and sound-status (157x20) in the
    status bar, the Music "steps aside" switch (233x20), the sound sliders' 6 px tracks, the 8 px column splitters.
35. (access, S2 BASE) Focus falls to BODY when the pressed control goes away: a Pro lit clear (turns disabled), Close
    the playlist, the screens line's X, Turn on Stage, the Simple/Pro switch (Enter twice). Simple's aria-disabled
    clears keep focus. Steps: Pro 1024, a slide up, Tab to "Clear slide (on screen)", Enter: activeElement BODY.
36. (access, S3 NEW) Hidden key chips are read out: names like "Clear all F1", "Black-out B", "Next →" keep the key
    while the chip is unseen (by design, ui/Kbd.tsx:8-10), and Clear all, Wallpaper, Black-out and the clears also carry
    aria-keyshortcuts (LayerBar.tsx:159/240/311), so the key is said twice.
37. (access, S3 BASE) The 23 "What is this? …" buttons each have a description equal to their name.
38. (access, S3 BASE) The LIVE section headings are named in capitals ("AUDIO", "STAGE SCREEN").
39. (access, S3 BASE) The Audience and Stage tooltips begin "Turn off the …", not with the name.
40. (access, S3 NEW) On keyboard focus both screens-line buttons show "No screen is set to Stage." (ScreensSaid.tsx:111);
    the X's tooltip never says Dismiss (alpha.23 showed no tooltip).
41. (access, notes on item 11) Cut focus rings also on: the first playlist row (cut at the top by the playlist tree), and
    every 24 px status-bar control, which loses its bottom 2.5 px to the window (Help, Set up Stage screen…, the X, Turn
    on Stage).
42. (cuestill prep, S2 BASE) The practice show (PracticeShow.tsx) shows the SHOW's pending video cue, and its Go acts on
    the hall's screens: the strip reads the show's engine. Practice should show no show cue (or its own).
43. (cuestill review SHOULD-1, the chosen trade) Go, Cancel and the zoom row sit under the time bars, so they move ~36 px
    as a time bar comes or goes (the picture, Next, Back, Oops and the bars' Play/Pause stay still).
44. (cuestill review SHOULD-3) docs/screenshots/live-zoom.png shows the zoom buttons' old place (no new pictures without
    the owner's ask: with the picture round, item 14).
45. (cuestill review SHOULD-4) The spec checks added in c3c4c1948 (Cancel watching the time bar's Pause; the Tab order
    with a video playing) never ran red on base a78d5197c.
46. (cuestill hands-on, SHOULD-2; the release lead: a compact card at small widths AND a key for the cue's Go, none today) At 1024x645 in Pro (LIVE block not standing), with a time bar up and a cue waiting, Go
    ends at 458.5 px of 576 visible; stacked extras push it out of sight: one LIVE line + PiP strip + short notice -11 px,
    with a long notice -77, worst -101 (base keeps Go at the top, +316..+441). Still reachable by scrolling or Tab. A
    compact one-row card (or the card's Go beside Next) would keep it in sight.
47. (cuestill hands-on, BASE) Go, then the same video put up going round AT ONCE, then the other video cued: the cue
    stays "Preparing first frame…" (Go disabled) for 30 s+ (picture pages never ready; with 800 ms between Go and the
    loop it gets ready). a78d5197c does the same. The trigger (cuestill's builder): a loop put up BEFORE Go has landed on every picture page
    (a page prepares a cue only when nothing is leaving and nothing uncued is coming in, BackgroundMedia.tsx:532-543);
    video-cue-still's test 3 waits for Go in step, then the loop alone, before cueing.
48. (saidwords review SHOULD-2) The screens line's action buttons' tooltip words ("…: opens Screens, to give a display the Stage job") never reach screen readers (names and descriptions unchanged); give them as descriptions.
49. (big a24, the delegate's C) Depth for every appearance (item 2) back to alpha.25: the owner's own Follow-only decision; also widens the GPU-pipeline risk to every look.
50. (big a24 depthall, item 10) LIVE's 4 px ring alone stays ~1.30:1 dark / 1.56:1 light inside look-depth.test's 'under alpha 0.3' pin (the 2 px frame carries LIVE at 3.41 / 4.32:1). A stronger ring (1.5:1 dark, alpha ~0.42) moves that design pin: the owner's call.
51. (big a24 bar, item 7, the delegate's C: the owner's own rule) The gappy bar at 1280: compact clears are 32 px squares centred in 103-152 px held rooms (centre to centre 130-137 px). A: a compact clear fills its held room (dimmed, icon only, words/key in its tooltip; undoes 'shrinks to a dimmed icon'). B: keep the squares, narrow the rooms from 1280 by dropping the lit clears' icon (~10 px less each side, still gappy). The owner's call.
52. (big a24 cuerace, the release lead) The engine-side fix for item 47: show-engine.ts backgroundLayer's 'same' branch keeps the cueId (feeds the phones, the stream and the saved state too); alpha.24 fixes it in render/background-slots.ts only.
53. (big a24 depthall, item 19 findings) The ring under the content needs more than the sheet/Undo/slide-grid fixes copylook tried: LIVE's rows are cut at the foot (and at the top while the whole column scrolls), and coloured rows scrolling past any column's foot would show square corners; it needs a layout change (a 4 px foot in Depth) touching live-stand/fit. alpha.25.
54. (big a24 helpcards) After the '?' cards draw over the window, every caller's help.card slot gets null: dead code in Panel, Middle, OpenPlaylist, LayerBar, StatusBar, NextBack, LivePreview, Header and others (each owner may drop it); LayerBar.tsx:281's comment is wrong; docs/screenshots/what-is-this.png shows the old place (the picture round).
55. (big a24 middlehelp notes) The Library sheet's search box still narrows 28 px with Help on (its ? is in PresentationList.tsx); at 1024 x 645 a presentation's name has ~158 px at rest instead of 194 (ends in … sooner; whole name in its title). App.tsx:207's comment 'Keyboard Shortcuts… (Pro Mode)' is out of date after keys.
