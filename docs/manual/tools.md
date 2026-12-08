# Tools

The tools a sabha needs now and then each have a button of their own in the right column, after **Timers**: **Lower Thirds**, **Video inputs**, **Picture in Picture**, **QR code**, **MIDI controller** and **OSC control**. They are Pro Mode's.

## The tool buttons and the Tools menu

**What it is.** A button for each tool under **LIVE**, after **Timers**. Press it and the tool opens beside the buttons, with a line saying what it does and the button that opens its window. One tool is open at a time, and none when Drashti starts. It scrolls beside the buttons while LIVE stays still; in a short window, if **Chat** is open and its messages would not fit whole there, the whole column scrolls instead. **Tools** in the menu bar has the same, and choosing one there opens its tool too: Add a Video Input…, Picture in Picture…, QR code…, then Lower Thirds Studio…, MIDI Controller… and OSC Control…, and last, apart, **Ready? Check Before the Sabha…**, the check before the sabha (it was in the top bar until alpha.27).

**When you would use it.** Whenever you need one of these tools.

**How:**

1. Under **LIVE**, press the tool's button (**Video inputs**, say). Rest the mouse on a button to see its name.
2. Press the tool's button.
3. Press its button or its heading again to close it.
4. Or choose the tool from **Tools** in the menu bar.

![The eleven tool buttons under LIVE, with the Video inputs tool open beside them](../screenshots/manual-more-tools.png)

## Lower Thirds

**What it is.** A name, a title or a place across the bottom of the hall's screens, the stream, or both, coming in and going out in its own way.

**When you would use it.** When a speaker begins, so the hall knows who is speaking.

**How:**

1. Under **LIVE**, press the **Lower Thirds** button.
2. Press **Show** beside a lower third to put it up.
3. Press the same button, now **Hide**, to take it off.
4. **Studio** or **New…** opens the studio to make one; so does **Lower Thirds** along the bottom.

![The Lower Thirds panel with one up: its button says Hide](../screenshots/lower-thirds.png)

## The Lower Thirds studio

**What it is.** A window of its own for making lower thirds, with a live preview and five tabs: **Words**, **Style**, **Animation**, **Background** and **Timing**. **Templates** offers ready-made ones to start from.

**When you would use it.** Before the sabha, to make the night's lower thirds.

**How:**

1. Press **Studio** (or **New…**) under **Lower Thirds**.
2. Press **Templates** and click one to start from it.
3. In **Words**, type up to three lines (placeholder: "Placeholder Speaker", "Placeholder Title").
4. Set the **Style**, **Animation**, **Background** and **Timing**.
5. To see how it looks on the screens, choose **Behind the preview**: **Wallpaper** shows the hall's wallpaper, **Live** shows what the screens show now (**Dark** and **Light** are plain).
6. Press **Save**, then **Show** when it is time.

![The Lower Thirds studio: the list, the live preview and its five tabs](../screenshots/lower-thirds-studio.png)

## Video inputs

**What it is.** A camera or capture input on this computer (the video mixer's USB output, say), or a paired phone or tablet camera, named once and then one click away in **Media**. It goes up as the background, with the slide's words over it.

**When you would use it.** To show the camera or the mixer's picture on the hall's screens.

**How:**

1. Under **LIVE**, press **Video inputs**, then **Add a Video Input…**.
2. Choose the input by its small live picture, and give it a name, such as "Input 1".
3. Press **Add to Media**. Nothing goes up yet.
4. In **Media**, click it to put it up.

![The tool buttons under LIVE, with Add a Video Input… in the open Video inputs tool](../screenshots/manual-more-tools.png)

### Phones and tablets as cameras

Set up and pair cameras in Pro Mode. The named input can then be chosen like another video input, including in Picture in Picture or a stage layout’s video input box. The small Stage picture can show the selected live input. Input boxes in the separate **Stage preview** window show the input’s name.

1. In **Add a Video Input…**, choose **Phone or tablet camera…**. Give it a name. Under **Fit**, choose **Fit inside, with black around it** or **Fill the screen**.
2. For first setup, choose **Set up secure connections…**. Enter the HTTPS camera address supplied for this computer, including its port. The phones must reach that address and already trust its certificate chain. Choose **Choose certificate and key, then start** and select the supplied certificate chain and matching private key in the native dialogs.
3. Press **Add and pair**, then scan the private code with the phone or tablet. The one-use code expires after two minutes; closing an unused code cancels it.
4. In the phone’s browser, choose the front or back camera and preferred picture size, then press **Start camera** and allow its camera. Its microphone stays off. Keep that page visible; hiding or closing it stops capture.
5. Repeat for another named input. In **Media**, choose the input to put it up. **Change…** shows its preview and status, with **Pair or reconnect…** and **Disconnect**.

After a temporary network loss, the same open browser tab can reconnect. Disconnecting a phone, stopping connections or restarting Drashti requires a fresh pairing. **Stop connections** stops the service; **Forget secure setup** also removes its saved configuration and leaves the named inputs listed. The secure setup is kept through the operating system’s secure storage; opening its window does not itself ask for the keychain.

The camera address, certificate and phone trust must be supplied before setup; Drashti does not arrange them. A Sony FS700 uses an external HDMI/SDI wireless transmitter and receiver with a USB capture input, through the ordinary camera-input route.

## Picture in Picture

**What it is.** Something small in a corner of the hall's screens while the main picture carries on: the slides, a video input, or a picture or video.

**When you would use it.** To keep the slides in view while a video plays, or to show the camera small.

**How:**

1. Under **LIVE**, press **Picture in Picture**, then **Picture in Picture…**.
2. Under **What goes in the box**, choose what goes in it.
3. Choose **Where it sits**, the **Size** and how it comes on.
4. Press **Show in the box**. Under **LIVE**, **Swap** and **Take off** work on it.
5. **Picture in Picture** in the top bar (beside **Phones**) and along the bottom opens this window too. While the box is up the one along the bottom is lit: press it to take off the box alone.

**Taking it off.** While a box is up, the **Picture in Picture** tool says **On**, and its first line names what is in the box with **Take off Picture in Picture**; **Picture in Picture…** has the same button at its foot, the line under **LIVE** has **Take off**, and so does the lit **Picture in Picture** along the bottom. Each takes only the box off: the main picture, the background and the sound stay as they are. While you practise a playlist, this window only chooses and previews: see **Playlists and wallpapers › Practise this playlist**.

If a video in the box cannot play, the box closes and a notice names it: see **LIVE, Back and Next › When a video cannot play**.

![Picture in Picture…: what goes in the box, where it sits and its size](../screenshots/manual-pip.png)

## QR code

**What it is.** A large code that phones can scan, made on this computer with no internet: a slide, or a picture to save with **Download…**. It can have a logo in its middle.

**When you would use it.** To share a link or a few words with everyone in the hall, or to print the code on a poster or a notice.

**How:**

1. Under **LIVE**, press **QR code**, then **QR code…**.
2. Paste a link or type words under **Link or words** (300 letters at most).
3. For a logo in the middle, press **Choose a Picture…** and choose it: a PNG or JPEG, such as the mandir's logo from the setup kit. Drashti remembers it. **Logo in the middle** turns it on or off.
4. Check the code. For a slide with the code alone, untick **Words under the code**.
5. Press **Make the slide**. It comes into the library, ready to put up.
6. Or press **Download…** and choose where to save it. Drashti saves the code as a PNG picture and an SVG picture, with no words.
7. Scan it with a phone before the sabha.

![QR code…: a placeholder link and its code](../screenshots/manual-qr.png)

## MIDI controller

**What it is.** A pad, keyboard or foot switch that runs **Next**, **Back**, **Clear all**, **Black-out** and the **Wallpaper**.

**When you would use it.** When an operator prefers pads or a foot switch to the keyboard.

**How:**

1. Plug the controller in.
2. Under **LIVE**, press **MIDI controller**, then **MIDI controller…**, and choose the device.
3. For each action, press **Learn**, then the pad.
4. Close it. The pads work in Simple Mode too.

![The MIDI controller window: the device, and each action's pad](../screenshots/midi-dialog.png)

## OSC control

**What it is.** OSC lets a sound or lighting console, or Companion on a Stream Deck, on the mandir's network, run **Next**, **Back**, the clears, the covers, timers and messages. It is off until someone turns it on, and has no password.

**When you would use it.** When the sound desk should move the slides, or a Stream Deck should (since alpha.23 Companion uses OSC, not a phone's pairing).

**How:**

1. Under **LIVE**, press **OSC control**, then **OSC control…**.
2. Set the **UDP port**, and list each sender's address under **Allowed sender addresses**.
3. Turn on **Enable OSC control**, then **Save OSC settings**.
4. **OSC on** shows in the header; **Turn OSC off** closes it.

![OSC control…: the port, the allowed senders and whether it listens](../screenshots/manual-osc.png)

A screen reader hears changes in Running tools; a tooltip stays open while the pointer is over its words.
