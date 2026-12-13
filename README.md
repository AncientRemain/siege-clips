# Siege Clips

Saves Rainbow Six Siege highlights as video clips on its own: kills, headshots, multi-kills, aces,
clutches, and optionally plants, defuses and deaths. It records your screen into a rolling buffer
and reads the live match events of the stats.cc overlay, so it knows what happened and when.

The clips show up in a **Clips** tab in the stats.cc window, next to Live Match. There you can
browse them, trim and crop them (vertical and square for Shorts/TikTok), change speed and
volume, fit them under a size limit for Discord, and join several into a montage.

Siege Clips is a fan-made add-on. It is not made by or affiliated with stats.cc, overlayed or
Ubisoft, and it never touches the game: it reads the overlay's log and records the screen.

## Install

You need Windows 10 or 11 and the [stats.cc](https://stats.cc) desktop app with its in-game
overlay turned on (kill events come from it).

1. Open the [latest release](https://github.com/AncientRemain/siege-clips/releases/latest) and
   download `Siege-Clips-Setup-<version>.exe` under **Assets**.
2. Run it. Windows may say "Windows protected your PC", because the installer is not code-signed
   (that costs money every year). Click **More info**, then **Run anyway**.
3. Pick the options and click **Install**. It installs for your Windows account only, without an
   admin prompt, into `%LOCALAPPDATA%\Programs\Siege Clips`.
4. Start Siege Clips, then stats.cc, and play. Clips are saved to `Videos\Siege Clips`.

The installer brings everything: Siege Clips, FFmpeg and the helper programs, plus **Siege Clips**
and **stats.cc without ads** in the Start menu (the second starts stats.cc with its ads blocked,
also when Siege Clips is not running), and optionally a desktop shortcut and starting with
Windows. Uninstall from Settings > Apps > Installed apps; your clips and settings stay.

To share it with friends, send them the release link above. Everyone gets updates the same way.

## Updates

Siege Clips checks this page for a new version when it starts and every 4 hours. A new version
is downloaded in the background and checked against a notice signed with the Siege Clips release
key (so only versions published from here are ever installed). Then, in Settings > Updates:

- **Automatically, when Siege is closed** (the default): it installs once Siege is closed and the
  Siege Clips window is not open (or when you quit Siege Clips), then Siege Clips starts again in
  the tray. A clip being saved or an export finishes first. Takes about 10 seconds.
- **Ask me first**: it says when an update is ready; click **Install now** in Settings.
- **Only when I check**: nothing happens until you click **Check now**.

Updates keep your clips, settings, shortcuts and start-with-Windows choice. The new version goes
into a folder next to the old one first and replaces it only when complete, so a failed update
leaves the old version working (Settings then says why, with a link to the download page).

## When stats.cc updates

stats.cc updates itself often, and a new version can change the things Siege Clips relies on:
how the overlay reports games, the look of its tab bar, or its ad servers. Siege Clips notices a
new stats.cc version, looks for a Siege Clips update straight away, and keeps checking what it
needs (Settings > stats.cc):

| Check | What it means when it fails |
| --- | --- |
| Game events | No events from the overlay for 4 minutes while Siege runs. |
| Event format | The events no longer have what the clipper reads (who killed whom, which player is you). |
| Clips tab | The tab cannot find its place in the stats.cc window. Siege Clips still opens from the tray. |
| Ad block | stats.cc would not load with its ads blocked, so it runs with ads (nothing breaks). |

A failing game-events or event-format check is also shown at the top of the library. **Copy
report** copies the versions and the checks (no player names, clips or file paths) to send to
whoever looks after Siege Clips.

Fixes come two ways:

- **A new Siege Clips version** for changes that need code, installed as above.
- **stats.cc fixes** in [`compat/`](compat/README.md) for quick ones: new ad servers to block,
  or turning the Clips tab or the ad block off for one stats.cc version until a fixed Siege Clips
  is out. Every copy reads them within a few hours, without updating.

## Use

1. Start Siege Clips, then stats.cc. Siege Clips sits in the tray. Started in this order, stats.cc
   opens without its ads (see below).
2. Play. While Siege runs, the screen is recorded into a buffer (8 minutes by default, kept on
   disk and overwritten). When a round ends with a highlight in it, the clip is cut from the buffer
   and saved to `Videos\Siege Clips`. In modes without rounds, kills close together become one
   clip a few seconds after the last of them.
3. Press **F9** to save the last 30 seconds by hand.
4. Open the **Clips** tab in stats.cc (or the tray icon) to watch and edit clips.

In the library, click a clip to open the editor. Ctrl+click or the check mark selects clips for a
montage. Drag a clip onto Discord or a folder to share the file.

In the editor: Space or K plays and pauses, the arrow keys step one frame (with Shift, one
second), I and O set the start and end of the trim, Esc goes back to the library. Exports are
saved as new clips; the original stays as it is.

### What makes a clip

Settings, under Clips, decides which rounds are saved:

- Kills, headshots, multi-kills, aces and clutches; plants, defuses and your deaths if you want.
- **Kills of a kind**: knife kills; gadget kills (Noor's Horus Lance Launcher, frag grenades,
  Nitro Cells, claymores, breach charges and other gadgets that kill), named after the gadget;
  long shots from a distance you set; the opening kill of a round; kills with guns or gadgets you
  pick from a list.
- **Players**: a clip when one of the players you name dies, killed by anyone or only by you.

A clip made for one kill of a kind holds that kill, not the whole round.

### The clip page

Under the title, one line says what the clip is: map, mode, round, when it was recorded, its
length, resolution and size.

Kills are listed like the in-game kill feed: your operator, the gun or gadget, and the operator
you killed, with the distance, where it hit and whether it was the opening kill. Click one to jump
to it.

The **Damage Report** is stats.cc's in-game damage report for the clip's round: a row for each
player you fought, with the damage you dealt (left) and took (right), stats.cc's figure with the
hits on the head, body and legs (the killing hit in red), who killed whom, their operator and name,
and a picture of the weapon or gadget. DMG CONVERTED is how much of your damage went into enemies
who died. Point at a row for its breakdown: who won the duel, who hit first and how fast the other
hit back, both players' health over time with the round clock, and every hit you dealt and took
with the gun and its attachments, the rooms, the distance and the height. Click a row to play that
fight, or a hit on the chart to play that hit. The weapon pictures and names come from stats.cc.
As in stats.cc, the Round menu picks any round of the clip's match, **Whole lobby** shows every
player's damage, damage taken, kills and average per round (point at one for their round), and
**Round** shows the round's timeline of your hits, the kills and the gadgets, with each gadget's
damage. Each match's rounds are kept next to the clips (`.library\matches`, a few hundred KB a
match); match files no clip belongs to are removed after a day.

While the clip plays, the enemy you are fighting is shown on the right side of the video with their
health, from the round's damage events (the heart button hides it). This is for watching clips
back only: the overlay reports damage when a round ends, never during it, and showing an enemy's
health in a live round would be an unfair advantage.

Clips saved before 1.5 kept only part of their round. When the app starts it fills in the rest
from the stats.cc overlay's logs, which keep about a week of games: each clip's round is found by
its kills (same victims at the same moment). Clips the logs no longer cover keep what they were
saved with.

The library groups clips by day and match; each card shows your operator, the weapon and the
operators you killed. The toolbar shows the space the clips take.

### Storage

Settings, under Saved clips, shows the space the clips take, the replay buffer's size and the free
space on the clips drive. **Storage limit** (off by default) keeps the clips under a size: when a
new clip or export goes over it, the oldest clips are deleted for good (the Recycle Bin would keep
the space in use). Favorites, the clip just saved and clips being exported are never deleted.
Only Siege Clips' own clips are counted or deleted, never other files in the clips folder. Setting
a limit below what the clips take asks first and says how many clips go. Sizes are counted like
Windows does (1 GB = 1024 MB).

Operator icons are stats.cc's own, downloaded once each from `static.stats.cc` (only the
operator's name is in the request) and kept with the settings.

**Live** shows whether recording runs, whether the overlay is sending events, and the current
match. **Settings** has what makes a clip, clip length, recording quality, audio, folders, the
hotkey, and start with Windows.

## The Clips tab in stats.cc

stats.cc's files are signed and checked, so they are not changed. The tab is a small window of
Siege Clips drawn over the stats.cc tab bar, and the Clips page is drawn over the stats.cc page
while the tab is open. `native\siege-dock.exe` finds the stats.cc window, measures its tab bar from
a picture of the window, and keeps those windows lined up with it as you move and resize it.

- The tab only appears while stats.cc is the active window, and our windows stay just above
  stats.cc, so they never cover the game or other apps.
- Clicking one of stats.cc's own tabs, its search box or its buttons closes the Clips page.
- While the Clips page is open, stats.cc's highlighted tab (a box in stats.cc 0.16, gold in older
  versions) is drawn like its other tabs.
- In a narrow window the tab shrinks to its icon. If even that does not fit, or stats.cc changes
  its layout, the tab is not shown and Siege Clips opens in its own window instead.
- Tooltips, menus and dialogs over the tab bar do not hide the tab: while stats.cc keeps its size,
  the last good position is kept for up to 45 seconds while the tab bar is measured again.
- If stats.cc is raised above the tab without becoming the active window, the tab is put back on
  top within a fifth of a second.
- Clicking the tab while another window covers part of stats.cc brings stats.cc and the Clips
  page to the front together (the tab never takes the focus itself, so before 1.2 the page could
  open behind that window and the click seemed to do nothing).
- Turn it off in Settings, under stats.cc: **Clips tab in stats.cc**.

## Ads in stats.cc

Siege Clips can start stats.cc with its ad servers blocked (Settings, stats.cc: **Block ads
in stats.cc**, on by default). It does not change stats.cc's files: stats.cc is restarted with
Chromium's `--host-resolver-rules` switch, which makes about 230 ad and tracking domains (Google
ads, Amazon, Criteo, Taboola and the other bidders) unreachable for stats.cc only. Nothing else on
the PC is affected. stats.cc's own "Get Premium" boxes are part of its page and stay.

- A stats.cc that opens while Siege Clips runs is restarted at once with the block, which takes a
  second or two. One that was already open is left alone; Settings then offers **Restart
  stats.cc**.
- Without its ads stats.cc runs as 4 processes in about 500 MB, instead of 18 in about 1.2 GB.
- If stats.cc does not load with the block (it quits, or its page reports that its ad loader
  failed), it is started again normally and stays that way until stats.cc updates or you restart
  it from Settings. Its ad loader (htlbid.com) is never blocked because the page waits for it.
- Turning the setting off restarts stats.cc with its ads.

## Recording load

Recording is kept light so it does not slow the game down:

- The screen is captured and encoded on the graphics card. With an NVIDIA or AMD encoder the
  frames go from Desktop Duplication straight into the encoder and never pass through the CPU. The
  NVIDIA encoder uses a fast preset, about half the encoder load of the default one. Measured at
  1440p 60 fps on an RTX 5070: about 1% of the 3D engine, 9% of the video encoder and 3% of one
  CPU core.
- Without a graphics card encoder, the CPU encoder uses its lightest preset on at most 4 threads.
- Saving a clip decodes and scales the buffer on the graphics card too (NVIDIA): a 12-second
  1440p60 clip took 2.8 s of CPU time instead of 22 s, peaking at 6% of the CPU instead of 53%.
- With an NVIDIA or AMD encoder the buffer is always the full screen; **Resolution** applies when
  a clip is saved.
- Every FFmpeg run is below normal priority, so the game goes first when the CPU is busy.
- Whether Siege and stats.cc are running is read by `native\siege-dock.exe` from one process list
  every 2 seconds, instead of starting `tasklist` every 3 seconds (about half a second of CPU each
  time).

## Where things are

| What | Where |
| --- | --- |
| Clips | `Videos\Siege Clips` (change in Settings) |
| Recording buffer | `%LOCALAPPDATA%\Siege Clips\buffer` |
| Downloaded updates | `%LOCALAPPDATA%\Siege Clips\updates` |
| Settings | `%APPDATA%\Siege Clips\settings.json` |
| Operator icons | `%APPDATA%\Siege Clips\icons` |
| The app (installed) | `%LOCALAPPDATA%\Programs\Siege Clips` |
| Overlay events read | `%APPDATA%\overlayed\apps\<stats.cc id>\logs\overlayed-<date>.log` |

Siege Clips connects to GitHub (updates and stats.cc fixes: plain downloads, nothing about you is
sent) and to `static.stats.cc` (operator icons, once each).

## Publishing updates (owner)

Releases are made from this repository with the release key, which lives only on the owner's PC
in `..\siege-clips-private\signing-key.pem` (next to the project folder, never committed).
Installed copies only accept files signed with it: keep a copy of that file somewhere safe (a USB
stick or a password manager). Without it, installed copies cannot be updated any more; everyone
would have to install a new version by hand.

A new version:

1. Make the changes and run `npm test`.
2. Raise `version` in `package.json` (for example 1.3.0 to 1.3.1).
3. Write what changed in `release-notes/<version>.md`: a few plain lines, shown in the app and on
   the release page.
4. Commit and push, then publish:

```powershell
git add -A
git commit -m "Siege Clips 1.3.1"
git push
npm run release -- --notes-file=release-notes/1.3.1.md
```

`npm run release` builds the installer, signs the update notice and publishes both as the GitHub
release `v<version>`. Installed copies pick it up within 4 hours (or at their next start). It uses
the GitHub sign-in Git already has; `--dry-run` shows what it would do.

stats.cc fixes without a new version: edit `compat/rules.json`, then `npm run sign-compat`,
commit and push (see [compat/README.md](compat/README.md)).

On a new PC: install Node.js 20+, Git and FFmpeg (`winget install Gyan.FFmpeg`), clone the
repository, put the key file in `siege-clips-private\signing-key.pem` next to it, then
`npm install`.

## Development

Needs [Node.js](https://nodejs.org) 20 or newer, and FFmpeg 6 or newer on PATH or set in Settings
(for example `winget install Gyan.FFmpeg`).

```powershell
npm install
npm run build:native                       # the helper programs in native\ (C# compiler in Windows)
npm start                                  # run from source
npm test                                   # tracker, clip cutting, storage, updates, stats.cc checks
node tools/dev-server.js --port 47800      # the UI in a browser with sample clips, never records
node tools/replay-logs.js                  # replay saved overlay logs and print the highlights found
.\native\siege-dock.exe --analyze x.png | Out-Host   # what the tab finder sees in a picture of stats.cc
npm run installer                          # dist\Siege-Clips-Setup-<version>.exe
npm run test:installer                     # install, self-update and uninstall it in a temp folder
```

The installer is built in five steps: the helpers are compiled, FFmpeg is copied from PATH, the
stats.cc launcher is built from `launcher\`, electron-builder packs the app into
`dist\app\win-unpacked`, and the installer and uninstaller (`installer\*.cs`, in stats.cc's
colours) are compiled with the C# compiler in Windows. The app folder is zipped onto the end of the
installer. `node tools/build-installer.js --skip-app` repeats only the last step.

Installer switches: `--test-dir <folder> --quiet` installs into that folder for a test, with the
shortcuts next to it, and leaves the start-with-Windows entry alone; `--snap <folder>` saves a
picture of every page; `--quiet --update [--relaunch]` is what the app runs to update itself.
`Uninstall Siege Clips.exe --quiet` removes an install without a window.

`tools/dev-server.js --update-state ready` (or current, downloading, ask, failed) shows Settings >
Updates in that state without downloading anything.
