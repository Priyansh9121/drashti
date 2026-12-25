# The show

> Drashti is built independently for use at a BAPS mandir. It is not an official BAPS product.

This was part of the README, and moved here word for word. [Every page](../README.md).

## Running a show

Since alpha.28 the right column has named **Tools** buttons under LIVE: **Audio**, **Stage screen**, **Messages**, **Chat**, **Timers**, **Lower Thirds**, **Video inputs**, **QR code**, **MIDI controller** and **OSC control** (Picture in Picture is the top bar’s alone, below). They are two a row, or one a row from 1360 px wide or with the live column dragged near its narrowest. One tool at a time opens right under its own button, none when Drashti starts: press a button to open its tool, and again to close it; the open button has a bar along its bottom edge. Each running tool says so in its own button: its icon (in the warning colour when it needs a look), Chat’s count of new messages, and words when there is one button a row. Its tooltip and screen-reader name say the whole status. Tab reaches the buttons as one stop; ↑, ↓, Home and End move between them.

**LIVE** is 420 px wide by default in a window 1400 px wide or more, 380 below; a width you choose stays yours. Enter or a double-click on its divider puts the default back, following later window resizes. **Back** and **Next** sit under the picture, Next 1.8 times as wide with its **Space** key; **Up next** is below them, its small picture and its words, or **Nothing next · Choose a row**. **Oops** is last on the LIVE heading’s line. Simple Mode has the same Back, Next and next picture with its words below, and F9 for Oops with no button. In a window under 700 px tall the compact LIVE block keeps the whole picture, Audio and Video share one row with named icon switches, and an open tool scrolls in its own room while LIVE stays still. Up to 740 px tall, opening a tool never moves LIVE.

**Messages** and **Timers** keep their lists in their panels under LIVE. Only **New message**, **New timer** or a row’s **Edit** opens a small window: **Save** keeps it and closes the window, **Cancel** leaves it as it was, and a timer also has **Delete**. A message with no blanks to fill has **Save and show** too. One editor of each kind opens at a time; another New or Edit brings it forward and asks you to finish it first. A message’s bin is in its panel row, with **Undo** in the operator window. Closing an editor leaves messages up and timers running.

**Picture in Picture ↗** in the top bar opens its own window beside Drashti, with **LIVE** or **OFF** across its top; opened again, the same window comes forward. **Tools › Picture in Picture…** (Pro Mode) opens the same window; there is no tool button or tool panel for it. Simple Mode has it in its top bar too. The window remembers the last kind chosen, shows a first-time hint with **Got it**, and has its own **?**. Choose what to show small, then **Layout**: **Slides big, speaker small**, **Side by side**, **Speaker big, slides small** or one of your own. **Go live in Picture in Picture** puts it up; **Put this in instead** changes its source, and **Go off** takes it off. While it is up the top-bar button has a red tint and dot. **Edit layouts…** opens **Picture in Picture layouts** in Drashti’s window: **New** or **Duplicate**, move and size the **Slides** and **Speaker** boxes, choose what is behind them, their white borders and rounded corners, then **Save**. Duplicate a built-in layout to change it. **Swap big and small** exchanges the boxes’ places in Side by side or a layout of your own. The classic corner box still has its corners, sizes and motion. A corner box moves clear of messages and returns as they go; a box you dragged stays put.

The clears along the bottom keep their places in every state; a lit clear shows its word and key with no icon and an empty one its dimmed icon and word, and from 1280 px wide Clear all, the Wallpaper and Black-out add their icons. **Lower Thirds** opens its studio beside the clears, with its short name **Thirds** at 1024 px and narrower. Picture in Picture has no button along the bottom in alpha.28. In practice its top-bar button opens **Picture in Picture…** with a line saying to end practice first; Lower Thirds opens no studio and says why. A studio already open closes as practice begins, asking first when it has changes not saved. Message and timer editors close too, and New or Edit asks you to stop practising first.

**Lower Thirds** has 106 three-dimensional designs in five kinds, **Simple**, **Standard**, **Premium**, **Festive** and **Playful**, each with its own way in and out, and 308 older ones under **Older designs**. Some are drawn in 3D where the computer has a graphics chip; without one, and on phones, they play flat. With Reduce motion the gallery shows each still, with **Play preview**. **Style › Logo** puts your own picture at the start of the panel.

The opening has no black: its photo is up from the first frame while a warm gold glow blooms over it, and the lamp’s light washes out into Drashti’s window. The default photo has a slow push-in with depth, made from that photo; Reduce motion or **Motion** set to **Reduced** keeps it still. A photo you choose stays your photo. Drashti’s gold-bowl lamp, made in Blender, lights the first start’s welcome and the opening; the empty places and the top bar show plain icons, no diya pictures. The Gujarati wordmark **દૃષ્ટિ** sits beside Drashti in the top bar where there is room, maroon behind gold. **Help › About Drashti**, last after a line in both modes, shows the lamp, the version, what Drashti is for and what it runs on; **Close** or **Esc** closes it.

In the operator window, if a focused control disappears or becomes disabled, the keyboard stays in its part of the window and Tab continues from there; closing a dialog returns to its opener, or that part if the opener has gone.

**The top bar’s LIVE** names anything up on the audience screens, the stream or the hall’s sound, including a lower third, a message, audio or the audience’s timer. Once everything is cleared, **Off** sits beside **Cleared: …** Turning **Help** on or off keeps the top bar’s buttons in place. The group keeps **Stream**, **Phones**, **Picture in Picture ↗**, **Screens**, **Audience**, **Stage** and **Simple Mode** together; as room narrows, some buttons show their icons alone, still named on hover and for screen readers.

This section moved to [docs/running-a-show.md](../running-a-show.md) (26 Nov 2026), word for word: how each part of a show works, and why, from the screens, the stage and Simple Mode to playlists, the slide editor, backgrounds, music and sound, the opening and the shortcuts.

## Sabha flow

Open **Sabha flow** under **Library** and choose a PDF to read its running order or view its pages. Since alpha.27, in Pro Mode, a row's **Edit**, **Add item below** and **Remove** change Drashti's list, never the PDF (in a narrow column, as in a 1024-wide window, they fold into **⋯**, which opens the row's menu; its right-click menu, or **Shift+F10**, also has **Add item above…**; **F2** edits a row and **Delete** removes it, each change with one **Undo**); the changes are kept with the PDF across restarts and show on a paired phone at once, **Now** stays on its item, and **Replace…** reads a new PDF afresh (`flow:edit` in `src/main/sabha-flow/sabha-flow-store.ts`, `src/shared/sabha-flow/sabha-flow.ts`; `sabha-flow/FlowViews.tsx`, `FlowItemDialog.tsx`). In the operator window, drag the PDF page with the mouse to move it both ways, or type 25% to 400% in **Zoom** and press Enter or leave the box; Escape restores the current zoom; after Enter or Escape the PDF page has the keys, so → and Space move the show at once. Zooming keeps your place.

## Cue and playlist crossfade

In Pro Mode, Cmd+Enter on a Mac or Ctrl+Enter on Windows does what Go does, but only for the current ready manual cue. It does nothing in the practice show, in Simple Mode, while typing or in a dialog; Space keeps Next on show controls.

In Pro Mode, right-click a video and choose **Cue**. It loads paused at its first start point without changing LIVE. The cue card in LIVE says **Cue ready** once the playing pages have its first frame. **Go** starts that same loaded video at one shared moment; **Cancel** removes the cue. A page that reloads must get ready again. A manual cue comes back paused after an unexpected restart.

An open playlist’s **⋯ → Crossfade…** keeps a length of 0–10 seconds; 0 is off. A video with **When it ends → Next item** blends into the following video in its playing order, including Shuffle and Repeat all. The overlap is at most half the shorter video, so only two videos play at once. Both pictures and sounds follow the same clock. If the next video cannot get ready, the current picture holds and LIVE explains what to do. Cancelling that cue holds the current video at its end until you press Next. Original files stay unchanged.

A 4K video whose format this computer plays without the graphics chip’s help can get a lighter copy while idle.

Lighter-copy checks do less disk work while idle, saving the scan’s list changes at most once every 30 seconds, when the computer becomes busy and at close. A copy’s own changes are saved at once.

A stopped lighter copy stays stopped after a restart; Retry lighter copy can use a finished copy again without making it over.

A new pairing code scrolls into view while Phones is open; when Phones opens with a code already showing, step 1 shows first.

With a Windows contrast theme, disabled buttons and the Audience and Stage switches stay legible and look disabled.

Next pressed after a playlist’s blend is sent but before it begins lands on the video fading in, without skipping another item. A cued presentation still plays when Next is pressed.

A screen reader hears changes in Running tools; a tooltip stays open while the pointer is over its words.

An old encoder that ignores stop is forced to stop after three seconds.
