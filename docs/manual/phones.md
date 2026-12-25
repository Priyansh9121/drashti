# Phones and network

**Phones**, in the top bar, lets phones and tablets on the mandir's Wi-Fi work with Drashti: as a remote, as a stage display, or to chat. It needs no internet and costs nothing. Pair them in Pro Mode.

## Phones and tablets

**What it is.** The Phones panel: **1. Join the Wi-Fi** at its top, **Let paired phones and tablets connect**, the paired devices (each **Connected** or when it was last seen), **Pair a device** and **Show the Chat QR code**. **1. Join the Wi-Fi** shows a QR code that a phone's camera scans to join the mandir's Wi-Fi. It gives the phone nothing in Drashti, which it still pairs with its own QR code. In Pro Mode, **Set up Wi-Fi QR** makes it from the Wi-Fi's name, security and password; anyone who photographs that QR code can join the Wi-Fi.

**When you would use it.** Before a sabha where a phone remote, a stage tablet or the chat are used.

**How:**

1. Press **Phones** in the top bar.
2. A phone not yet on the mandir's Wi-Fi scans the QR code under **1. Join the Wi-Fi**. With none set up, the panel says so: join the Wi-Fi in the phone's settings instead.
3. Turn on **Let paired phones and tablets connect**. A note under it says which phones connect securely (Remote and Stage, paired at the secure address) and which do not: keep those on a Wi-Fi that visitors do not join.
4. Check each device in the list says **Connected**. Point at the round letters above the list for the names of those connected now.
5. Press **Remove** beside a phone that is lost, then keep **Hold to remove** pressed until it is full: it is cut off at once.

After an update of Drashti, a phone's page left open loads itself again and stays paired. A page in a private window must be opened again, and paired again if it asks.

Phones no longer send or receive files. Copy a volunteer's files to this computer, then press **Add files…** above the playlist, or drop them on it.

![The Phones panel](../screenshots/phones-panel.png)

## Pairing a phone or tablet

**What it is.** A phone or tablet joined to Drashti once, by its QR code, as a **Remote** or a **Stage** display.

**When you would use it.** The first time a phone or tablet is used.

**How:**

1. In **Phones**, type a **Name (optional)**, such as "Placeholder tablet".
2. Press **Pair a Remote device** or **Pair a Stage device**.
3. The first time on this phone or tablet, open **First time on this phone?** under the pairing QR code, scan its QR code and follow its steps to trust Drashti's certificate (see **The secure address** below).
4. Scan the pairing QR code with the phone's camera, and open the page it offers: Drashti's secure address, starting `https://`.
5. Use Safari 16.4 or later on an iPhone or iPad, or Chrome on Android.

![The pairing page on a phone, with six boxes for the code Drashti shows](../screenshots/phone-pair.png)

The Phones panel shows this computer’s current network address, including on a Mac. If its network changes, the panel’s address and codes follow while Drashti stays open; keep the phones on the same network and use the new address if they need to reconnect. If the codes show another network than the one the phones are on, turn **Let paired phones and tablets connect** off and on again.

## The secure address

**What it is.** Remote and Stage phones pair at Drashti's secure address, which starts with `https://`. Nobody else on the Wi-Fi can read what they send and receive, or copy a phone's access. Each phone has to trust Drashti's certificate once, in its own settings. The certificate works only on the mandir's own network, never for websites.

**When you would use it.** The first time each phone or tablet is paired as a Remote or a Stage display, and when Drashti asks a phone to move.

**How:**

1. Press **Pair a Remote device** or **Pair a Stage device**. The first time, Drashti makes its certificate (a Mac may ask for its password, to keep the certificate's key in the keychain).
2. In Drashti, open **First time on this phone?** under the pairing QR code, and scan its QR code with the phone. It opens a page of steps on Drashti's plain address.
3. On an iPhone or iPad: tap **Get Drashti's certificate**, then **Allow**. In **Settings**, tap **Profile Downloaded**, then **Install**. Then turn it on in **Settings › General › About › Certificate Trust Settings**.
4. On Android: tap **Get Drashti's certificate**. In **Settings**, search for **CA certificate**, tap **Install anyway** and choose **drashti-phones.crt**.
5. Check the certificate's SHA-256 fingerprint in the phone's settings starts with the code Drashti shows in **First time on this phone?**. If it does not, remove it from the phone and do not pair.
6. Scan the pairing QR code.

![The Phones panel, where a Remote or Stage pairing starts](../screenshots/phones-panel.png)

When this computer's address changes, Drashti makes a new certificate for it the next time a phone is paired; phones that trust Drashti need nothing new. A phone paired long ago may still use the plain address, and says **Move this phone to the secure address**: pair it again when it suits you. The Chat QR stays on the plain address. Without the computer's secure storage for passwords, there is no secure address: Phones says so, and Remote and Stage pair on the plain address as before.

## The phone remote

**What it is.** A paired phone or tablet that shows the sabha: LIVE's picture, the **Sabha flow** and the **Chat**, in both modes. In Simple Mode that is all, with no controls. In Pro Mode it also puts up a PowerPoint or a PDF from a playlist and moves through it. A PowerPoint goes as it was made: its own videos, sounds and slide timings play just as they do from this computer, and at its end the playlist goes on, or not, as you set it here. A phone never plays or changes any other video, picture or sound, or the timers or messages.

**When you would use it.** For a presenter who moves their own PowerPoint or PDF, or follows the sabha from the front.

**How:**

1. Pair the phone as a **Remote**.
2. In Pro Mode, tap a PowerPoint's or a PDF's slide in the phone's **Playlist** to put it up. Other items stay on this computer.
3. Tap **Next** or **Back** to move inside it. **Next** stops at its last slide, unless the presentation loops: then it goes round to its first.
4. Tap **Look closer** to see the screens' picture full screen, on the phone alone.
5. Companion and a Stream Deck use **OSC** instead (see **Tools**).

![The phone remote with a placeholder PDF live, and its notes](../screenshots/phone-remote-notes.png)

**When the Wi-Fi is slow or drops out.** Wait: do not pair the phone again. It finds Drashti by itself, and what it could not get, such as a lower third's picture, comes by itself too. A tap that reaches Drashti late, when the show has moved on, changes nothing, and after **Back**, **Clear slide** or a tapped slide the phone says so. Look at the phone, then tap again if you still want it.

## A stage display on a tablet

**What it is.** A paired tablet showing the stage screen, as a stage display does: the layout, its timers and the stage message.

**When you would use it.** When the speaker has no stage screen but a tablet on the lectern.

**How:**

1. Pair the tablet as a **Stage** device.
2. Set the tablet never to lock while it shows the stage.
3. It follows the **Layout** chosen in the **Stage screen** panel.
4. Tap **Full screen** to hide the browser's bars. The button steps aside after a few seconds, off the clock; a touch brings it back.

![A tablet as a stage display](../screenshots/tablet-stage-display.png)

## The chat

**What it is.** One group chat for this computer and the phones paired with it, as a WhatsApp group: each message with its sender's name and time. Phone remotes are in it, and the phones that scan the **Chat QR code**. It goes over the mandir's Wi-Fi only, shows today's messages only, and never shows on the screens or the stream. Every message is kept on this computer in the chat logs, deleted and cleared ones too.

**When you would use it.** When volunteers with phones need to tell each other, or the operator, something during the sabha.

**How:**

1. Press **Chat** among the tool buttons, after **Messages**.
2. Type in the box and press **Send** (or Enter). It says “Sent” once your message is in the chat. You write as **Operator**.
3. For more people, press **Show the Chat QR code** in **Phones**, and let each phone scan it within 10 minutes.
4. While Chat is closed, an envelope on its tool button says that new messages came in; in a smaller window their number stands beside it. It opens as you open Chat.
5. **Clear chat** empties it for everyone. **Remove…** under **People in the chat** cuts a phone off at once.
6. To delete one message for everyone, point at it, press the bin beside its time, then keep **Hold to delete** pressed until it is full. A person can delete their own on their phone.
7. **Chat logs** opens the folder of the chat logs: a plain-text file a day, every message with its time and sender, and who deleted one and when.
8. A new message from someone else pops up for about 10 seconds over the middle of the window, and waits while you point at it. Click it to open Chat (in Simple Mode only while Chat is chosen there), or × to close it.

![The Chat section under LIVE: a phone’s messages and the operator’s reply, with Chat logs beside Clear chat](../screenshots/chat-section.png)

![A message’s Delete, asked first: Delete this message for everyone?](../screenshots/chat-delete.png)

Opening Chat brings its newest messages into view. On a phone, type your name in the chat’s name field before sending; it remains editable while you type.

## The network

**What it is.** The mandir's own network, which the phones, a node and OSC use. The first time each is turned on, the computer's firewall asks once.

**When you would use it.** When setting up, or when a phone cannot find Drashti.

**How:**

1. When the Mac asks to accept incoming connections, press **Allow**. On Windows, tick **Private networks** only, then **Allow**. The one question covers both of Drashti's ports.
2. Use the mandir's own Wi-Fi, never a guest one. Chat QR phones, and phones not yet at the secure address, are not encrypted: keep them on a private Wi-Fi that visitors do not join.
3. Ask for this computer's address to be reserved in the router, so phones always find it.

![The Phones panel with its address](../screenshots/phones-panel.png)

A new pairing code scrolls into view while Phones is open; when Phones opens with a code already showing, step 1 shows first.
