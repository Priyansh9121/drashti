# Where everything is

> Drashti is built independently for use at a BAPS mandir. It is not an official BAPS product.

## The one rule

**A thing Drashti does has one word, and the same word wherever it lives.** The stream is `stream` in all four places:

| Place                     | What it holds                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/main/<word>`         | The work behind it: files, screens, the internet, the library. No window can do these by itself. |
| `src/renderer/src/<word>` | What a person sees of it, in a window or on a screen.                                            |
| `src/shared/<word>`       | What both of them must agree on: the words, the numbers, the shapes of things.                   |
| `tests/e2e/<word>`        | The tests that start the real Drashti and use it.                                                |

`src/preload` is the only door between a window and `src/main`.

## A new file

1. Find its word below. It goes in that folder, and in the shelf inside it that names its job.
2. A folder holds about 30 files. When one passes 40, give it shelves, named by job: never `misc`, `utils` or a number.
3. A name says what the file does, not when it was made: `card-fan.ts`, never `card-fan31.ts`.
4. A test of one file lies beside it, with its name: `card-fan.test.ts`. A test of the whole app goes in `tests/rules`.

## The words

**The show:** `engine` (what is up now, and what comes next), `render` (drawing it on a screen, the same everywhere; in it `transition`, the moves between slides, and `timer-shows`, how a timer looks to the hall), `outputs` and `screens` (the hall's and the stage's screens), `stage` (what the stage reads), `lower-thirds`, `messages-and-timers`, `pip` (picture in picture), `wallpapers`, `sabha-flow` (the running order), `simple` (Simple Mode), `opening` (the first picture as Drashti starts).

**What is shown:** `library`, `playlists`, `import` (files coming in), `links` (videos from a web address), `documents` and `decks` (PDF and PowerPoint), `pictures`, `sharpen` (clearer copies of small pictures), `media`, `editor`, `convert` (making videos play, cutting and joining them), `captions` and `video-captions` (words under a video), `shastra` (books), `calendar`.

**Sound and cameras:** `audio`, `music`, `sound` (levels and devices), `video-inputs`, `wireless-camera` (a phone as a camera).

**Out of the building, and round it:** `stream` (and the recording), `youtube`, `zoom`, `video-out` (to other programs), `network` and `web` (phones and tablets, and their pages), `chat`, `relay` (phones over the internet), `nodes` and `node` (other computers), `midi`, `osc` and `events` (other controllers).

**The window:** `operator` (the main window, by its parts: `top-bar`, `live`, `tools`, `today`, `keys`, `layout`), `appearance` (the colours), `motion` (how it moves), `ui` (the buttons, lists and dialogs every part uses), `styles`, `help`, `menu`, `windows`.

**Keeping it well:** `access` (which computers are let in), `backup`, `upgrade`, `update`, `recovery`, `logs`, `report` and `error-reports`, `performance`, `security`, `system`, `db` (the library's file; `db/migrations` is never changed, only added to).

`src/main/index.ts` starts everything, and `src/main/app` holds what it starts first.

## The tests

| Folder           | What it holds                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/**`         | Tests of one file, beside it.                                                                                                               |
| `tests/rules`    | Rules for the whole app: its `look`, its `words`, its `guides`, its `code`, its `releasing`, and the tools of the real tests (`e2e-tools`). |
| `tests/e2e`      | The real Drashti, started and used, by the words above. `helpers` is what they share; `hard` is long and rough use.                         |
| `tests/perf`     | How fast it is.                                                                                                                             |
| `tests/soak`     | Three hours without stopping.                                                                                                               |
| `tests/settings` | Settings for one kind of run each.                                                                                                          |

How to start each of them: [tests/README.md](../tests/README.md). A longer page, folder by folder: [the folders in detail](reference/folders.md).

## The rest

| Folder                     | What it holds                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `docs`                     | [Every page](README.md): the guides, the Manual, and how each part works.                              |
| `scripts`                  | What is run by hand or by GitHub: fetching the programs Drashti carries, checking, packing, releasing. |
| `build`, `resources`       | The logo, the installer's pictures, and what goes into the app as it is.                               |
| `access-list`              | The owner's list of who may use Drashti: it runs in the owner's own Google account.                    |
| `tools/audit`              | What is taken to a mandir on a USB stick to look at its computer.                                      |
| `LICENSES`, `third_party`  | Whose work is inside Drashti, and on what terms.                                                       |
| `vendor`, `out`, `release` | Fetched, built and packed: made on your computer, never sent to GitHub.                                |
