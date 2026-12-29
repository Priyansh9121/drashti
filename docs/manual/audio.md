# Audio and the levels

Under the live picture are two levels, **Audio** and **Video**, and under them the tool buttons, the first of them **Audio**: the audio playlists. Every sound Drashti plays goes to the mixer through the sound output chosen in **Screens**.

## Audio playlists

**What it is.** Lists of sounds that play one after another, with short fades, whatever goes on the screens.

**Ends at**, **Find in audio playlist**, and playlist files (M3U) are in Pro Mode.

**When you would use it.** For music before the sabha, or between its parts.

**How:**

1. Press the **Audio** tool button, then **+**, then **Create playlist**, or **Import** to bring sounds in.
2. Drag sounds onto a list to add them.
3. Press **Play** to start a list; **Pause** stops it where it is. A list stopped part-way plays on from that track.
4. Click a track to play from it.
5. **Fade out**, **Clear audio** along the bottom, or **F5**, fades the music and stops it. After a wrong press, **Oops** (**F9**) brings the music back, or takes off music started by mistake.

**Shuffle** plays the tracks in a drawn order from the next Play. **Repeat** goes round again at the end. While an audio playlist plays, **Ends at** follows its remaining tracks and their start and end points; **Goes round** appears with Repeat on. An end time waits while paused or while a length is not yet known.

**The player.** What plays now stands on a cassette: the song’s name, its list and its place in it on the label, and the keys below. The tape goes from the left reel to the right as the song goes on. Its reels turn while the song plays by itself; as soon as anything else is on the screens they stand still, and only the time counts. The small round key shows a record instead, and Drashti remembers which you chose. If you open another list while one plays, the player says which list **Play** would start.

**The song’s time.** The line under the name is the song’s own shape, quiet and loud, as soon as Drashti has made it; until then it is a plain line. Rest the mouse on it to read the time there, and click or drag to move the song.

Press **Find in audio playlist** above its tracks to find a name or original file name. **Enter** moves to the next match, **Shift+Enter** the one before, and **Esc** closes Find. The tracks stay in place. Find never chooses a track or plays a sound.

Audio’s **+ › Import** accepts an M3U file as well as sounds. An M3U makes a new audio playlist, named after the file, with its sounds in file order. Web addresses are listed as not taken and never fetched. Right-click an audio playlist for **Import a Playlist File (M3U)…** or **Export as M3U…**; the export is a UTF-8 `.m3u8` naming the files in Drashti’s library. The same 2,000-entry and 1 MB limits apply.

![The Audio panel: the player with its cassette, the audio playlists, and Music steps aside for a video](../screenshots/music-panel.png)

## Trimming audio

**What it is.** A new sound file (M4A) with only the part you choose. The original file stays unchanged.

**When you would use it.** To keep a short part of a longer recording ready for tonight’s playlist.

**How:**

1. In an ordinary playlist, right-click the audio row and choose **Trim (start, end and markers)…**
2. Set **Start** and **End**. Times can include milliseconds, such as **0:03.500**; the preview is private and silent.
3. Press **Save trimmed audio**. The row says **Preparing** and tells you why it waits or how far it has gone. Only this row changes to the new file; other rows and the original’s markers stay as they were.
4. Open Trim again and press **Stop** to cancel work that is still preparing. Accepted work can carry on after Drashti restarts.
5. **Undo** restores the row as it was before that Trim. If its audio is playing, take it off first and try Undo again.
6. **Reset to original** puts the original back in that row. Take the row’s audio off before using it, including sound that carries on under a later slide.
7. **Export…** in the finished row’s Trim saves a copy of the M4A file where you choose. A file already there is kept; Drashti uses a free name beside it.

In Pro Mode, **Start, end and markers…** in Media or Audio also offers **Save as M4A…** Choose Start and End, tick **Also add it to the library** if needed, then choose where to save. This makes a separate audio file. Saving the copy does not apply unsaved marker edits to the original; the dialog’s ordinary **Save** keeps those marker edits for the original’s uses.

![Start, end and markers… in Pro Mode: Also add it to the library ticked, and Save as M4A…](../screenshots/audio-save-m4a.png)

![Trim on a placeholder audio row: Start and End set, and Save trimmed audio](../screenshots/audio-trim-dialog.png)

## Sound and picture…

**What it is.** A small window for one video or sound: its own **Bass** and **Treble**, **Voice boost**, how much later its sound or its captions come than its picture, and a video's **Shape**.

**When you would use it.** For a talk that sounds muddy or thin, a video whose sound or captions are out of step with the speaker, or a video drawn too wide or too narrow.

**How:**

1. Right-click the video or sound (in **Media**, a playlist or **Audio**), then choose **More**, then **Sound and picture…**
2. Move **Bass** or **Treble**, or switch on **Voice boost**; it is heard at once, in the hall and on the stream.
3. Move **Sound delay** or **Caption delay** until they match the picture; **Reset** puts everything back.
4. For a video drawn the wrong shape, choose its **Shape**: **16:9 (wide)**, **4:3**, **1:1 (square)** or **21:9 (cinema)**. **As the file says** restores its original shape.
5. Changes are kept at once. Press **Done** when finished.

The whole picture is stretched to the chosen shape, then fitted to or filling its place as before. A video stretched to its place keeps that place's shape. The choice follows the file on every screen, node, **LIVE**, the picture-in-picture box and the stream, without starting it again.

This does not crop a new copy. For framing and blurred fill saved for the next showing, see **Library › Edit Video**.

![Sound and picture: a video's Shape below its tone and delay controls](../screenshots/manual-sound-picture.png)

## How loud: Audio and Video

**What it is.** Two levels just above **Audio** that set how loud the hall hears Drashti: **Audio** for the audio playlists and every sound, **Video** for the sound of the videos. Each goes from 0 to 100%, heard at once and smoothly, without stopping what plays: the fuller its line, the louder it is. In Pro Mode each has **−** and **+** at its ends.

**When you would use it.** When the music is too loud under the speaker, or a video is too quiet.

**How:**

1. Drag along the line: right is louder, left is quieter. Or press where you want it, and it glides there.
2. In Pro Mode, press **+** or **−** for a small step. Keep it pressed and it goes on until you let go.
3. There you can also turn the wheel, or move two fingers, with the mouse on the row.
4. Or put the keyboard on the line with **Tab** and use the arrow keys, Page Up, Page Down, Home and End.
5. The stream hears the same levels as the hall.
6. Drashti keeps the levels for its next start.

![How loud: Audio and Video, each with its slider between − and +; Video muted](../screenshots/manual-levels.png)

## Muting

**What it is.** The switch beside each level. With **Sound on** it plays; red **Muted** silences it at once. A status card says **Audio muted** or **Video muted** while it is. In Pro Mode a muted line is empty and says **Muted**, and its handle stays at the level it comes back to.

**When you would use it.** When a video's own sound should not reach the hall, or the music must stop for a moment without losing its place.

**How:**

1. Press the switch beside **Audio** or **Video**: it turns red, **Muted**.
2. Press it again to have the sound back at its level.
3. With the keyboard on it, press **Enter** (**Space** stays **Next** on this switch, even after **Tab**).
4. Drashti always starts with the sound on.

![How loud: Audio and Video, each with its slider between − and +; Video muted](../screenshots/manual-levels.png)

## Music steps aside for a video

**What it is.** A switch under the audio playlists, on to begin with. Under a video with sound, or a slide's own sound, the music fades down and comes back up after it.

**When you would use it.** Keep it on, so a video is always heard over the music.

**How:**

1. Leave **Music steps aside for a video** on in **Audio**.
2. Turn it off to keep the music as loud under a video.

![The Audio panel with Music steps aside for a video](../screenshots/music-panel.png)

## Same volume as the others

**What it is.** Every video and sound plays at about the same volume, in the hall and on the stream, so one file is never much louder than the next. The file itself never changes.

**When you would use it.** Always; turn it off only for a file that must play exactly as recorded.

**How:**

1. Right-click the video or sound and choose **More**.
2. Untick **Same volume as the others** to play it as it is.
3. Tick it again to have it as loud as the rest.

![A track playing in Audio: the player, with its time bar under the cassette](../screenshots/music-bar.png)

## Where the sound goes

**What it is.** The sound output that goes to the mixer, chosen in **Screens**. If it is not connected, Drashti plays on the computer's own speakers, and the **Sound** button beside the levels shows a yellow ⚠.

**When you would use it.** When setting up, or when the hall hears nothing.

**How:**

1. Press **Screens** in the top bar.
2. Under **Sound output**, choose the output that goes to the mixer.
3. Play a sound and check the mixer hears it.
4. Rest the mouse on the **Sound** button beside the levels: it always says where the sound goes.

![Screens: the sound output among the settings](../screenshots/screens.png)
