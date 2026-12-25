# Drashti

**One computer runs the whole sabha: the hall's screens, the stage screens, the live stream and the phones.**

Drashti is a free presentation app for BAPS mandirs, for Mac and Windows. One volunteer puts up kirtans, pictures, videos and words, and everyone sees them: in the hall, on the stage, at home on the stream, and on phones and tablets in the mandir.

> Drashti is built independently for use at a BAPS mandir. It is not an official BAPS product.

![Drashti's window: the playlists on the left, today's playlist in the middle, and what the hall sees on the right](docs/screenshots/operator-1920x1080.png)

## Get Drashti

| Your computer                          | Download                                                                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| A Mac with Apple silicon (M1 or later) | [Drashti for Apple silicon](https://github.com/Priyansh9121/drashti/releases/latest/download/Drashti-mac-apple-silicon.dmg) |
| A Mac with an Intel processor          | [Drashti for Intel Macs](https://github.com/Priyansh9121/drashti/releases/latest/download/Drashti-mac-intel.dmg)            |
| A Windows 10 or 11 PC (64-bit)         | [Drashti for Windows](https://github.com/Priyansh9121/drashti/releases/latest/download/Drashti-windows-setup.exe)           |

Each link always gives the newest release. A Mac needs macOS 13 or later; **Apple menu › About This Mac** says which chip it has.

**The first time you open it**, the computer asks if you are sure, because Drashti pays for no certificate. On a Mac, press **Done**, then in **System Settings › Privacy & Security** press **Open Anyway**. On Windows, press **More info**, then **Run anyway**. [The steps with every detail](docs/reference/downloading.md).

**Drashti opens only on a computer the owner has let in.** In its first window, type your Gmail and press **Request Access**. Once the owner says yes, an email brings you a token: paste it into the boxes, and Drashti opens.

## What it does

- **The hall and the stage:** words in Gujarati, Hindi and English, pictures, videos, PDF and PowerPoint files, on as many screens as the computer has. The stage has a view of its own, with the next slide and a clock.
- **Playlists:** the whole sabha in order, ready before it starts. **Next** and **Back** do the rest.
- **Lower thirds, messages and timers** over whatever is up, from a plain clock to big moving countdowns for the hall.
- **Making and mending:** change a slide, a printed line in a PDF or a video, and paint a background, without another program.
- **The stream and the recording:** to YouTube, and to two more places at the same time, with a camera and the words on it.
- **Phones and tablets:** a presenter moves the slides from a phone, and the stage can read from a tablet.
- **More computers:** another Mac or PC can drive more screens and follow this one.
- **Simple Mode:** a plainer window for a volunteer’s first time, with the playlist, the picture that is live, **Next**, **Back** and the sound.

| Simple Mode                                               | Lower thirds                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------- |
| ![Simple Mode](docs/screenshots/simple-mode-1280x720.png) | ![The lower thirds studio](docs/screenshots/lower-thirds-studio.png) |

The pictures show made-up words.

## Learn it

- **You run the show:** [the operator's guide](docs/operator-guide.md), or [the Drashti Manual](docs/manual/start.md), part by part.
- **You speak or present:** [the presenter's guide](docs/presenter-guide.md).
- **You look after the computers:** [the admin's guide](docs/admin-guide.md), [the setup day](docs/setup-day.md), [the parallel run](docs/parallel-run.md) and [the Windows checks](docs/windows-checks.md).

The guides are inside Drashti too, under **Help**, and need no internet. [Every page there is](docs/README.md).

## Build it

Ask the owner before you work on Drashti: the code can be read by anyone, but it has no open-source licence. With Git, **Node.js 22.12 or later** and **pnpm 12**:

```bash
git clone --branch phase1 https://github.com/Priyansh9121/drashti.git
cd drashti
corepack enable pnpm
pnpm install
pnpm hooks                      # once: looks for secrets before every push
node scripts/fetch-ffmpeg.mjs   # the video program some tests need
pnpm test
pnpm dev
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the rules and the way a change is sent. [docs/folder-layout.md](docs/folder-layout.md) says where everything is. [docs/reference/](docs/README.md#how-each-part-works) says how each part works, and why.

Built with Electron, React, TypeScript, Tailwind, SQLite, Vitest and Playwright.

## How far it is

Drashti is in alpha and used beside the mandir's old program. [What changed in each release](CHANGELOG.md) · [All releases](https://github.com/Priyansh9121/drashti/releases)

Something wrong? [Report it](https://github.com/Priyansh9121/drashti/issues/new/choose), with made-up words only: this page is public. A security problem goes [to the owner alone](SECURITY.md).
