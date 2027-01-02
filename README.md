# Timbrel

**Turn any song into your backing band.**

Timbrel splits a song into its parts, then hands you the mixing desk: mute your part and play it yourself, loop the hard bars, change the speed and key, and follow the chords and lyrics. There are two ways to use it:

- **[Timbrel Studio](https://studio.timbrel.de)** runs in your browser. Upload a song and choose up to 12 parts from 60 instruments. Your first song is free (up to 6 parts, no card); after that it's $4.99 a month or $24.99 a year.
- **Timbrel Desktop** is a free app for macOS, Windows and Linux. It splits songs into six stems on your own computer, and can use your own [Modal](https://modal.com) account for more instruments.

**Website:** [timbrel.de](https://timbrel.de) · **License:** [MIT](./LICENSE)

![The Timbrel studio — six stem lanes with waveforms, mute/solo/volume per stem, and a transport dock with tempo, key, loop, click and count-in](./apps/web/src/assets/studio.png)

## Timbrel Studio (web)

- **Pick your parts** — lead and backing vocals, individual drums, bass, acoustic and electric guitar, keys, strings, brass and more. Lead/rhythm guitar is in beta.
- **Practice mixer** — solo, mute and volume per part, section loops, speed and pitch, metronome and count-in.
- **Chords, key, tempo and sections** — worked out from the song, plus synced lyrics when LRCLIB has them.
- **Export** — download the stems, a backing track without your part, or a vertical video short.

Upload a file you have: MP3, WAV, FLAC or M4A, up to 10 minutes.

## Timbrel Desktop

- **Six stems from any song** — Demucs (`htdemucs_6s`) runs on your own GPU or Apple Silicon; a typical song separates in about 30 seconds, with BPM and key detected on the way.
- **Acoustic, electric, and more** — choose **Instruments → Modal GPU** to extract up to 12 categories per pass using MVSep Mega 53. Audio is uploaded to your own Modal workspace; the resulting FLAC stems are cached locally. See [cloud setup](./cloud/README.md).
- **Search YouTube, or drop a file** — one omnibox: find any song via yt-dlp, or drag in your own mp3 / wav / flac / m4a.
- **Practice tools** — per-stem mute/solo/volume, loop regions, real-time tempo and key (semitone) shifting, metronome click and count-in.
- **Synced lyrics** — fetched automatically from LRCLIB, scrolling with the playhead.
- **Multi-device output routing** — send any stem (or the click) to any output device: click to the drummer's in-ears, vocals to the singer's headphones, the rest to the PA.
- **WiZ concert lights** — discover Philips/Connected by WiZ bulbs on your LAN and drive their color and brightness from the live post-fader mix, with coordinated multi-bulb effects.
- **Playlists & export** — group songs into setlists; export stems, mixdowns, minus-one versions or click tracks, all FLAC.

Your library lives in plain files on disk — FLAC stems and a local SQLite database. YouTube search, lyrics, and optional Modal separation need the internet. Saved stems play and export offline; WiZ sync stays on your LAN.

## Install the desktop app

Grab an installer from the [releases page](https://github.com/SammitBadodekar/timbrel/releases) — macOS (Apple Silicon), Windows and Linux. Builds are unsigned for now: on macOS run `xattr -cr /Applications/Timbrel.app` once after installing. On first run the app downloads its separation engine (~1 GB, one time). See [RELEASING.md](./RELEASING.md) for how releases are cut.

## Build the desktop app from source

Prerequisites: **Node 22+**, **pnpm 9**, **Python 3.11** (3.13 won't work — Demucs' dependencies lack wheels), and `ffmpeg` on PATH for compressed inputs.

```sh
git clone https://github.com/SammitBadodekar/timbrel
cd timbrel && pnpm install

# one-time: the Python separation engine
cd sidecar
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cd ..

# run the desktop app
pnpm --filter desktop dev
```

The Electron app auto-detects `sidecar/.venv` in dev. See [`sidecar/README.md`](./sidecar/README.md) for the stdio protocol and engine details.

## Run the web studio locally

To work on the interface only, run it with built-in sample data. No accounts or keys are needed:

```sh
VITE_MOCK=1 pnpm --filter studio dev
```

The full stack also needs [Bun](https://bun.sh), Postgres, Cloudflare R2, Dodo Payments and a Modal deployment. See [`apps/api/README.md`](./apps/api/README.md), [`apps/studio/README.md`](./apps/studio/README.md) and [`cloud/README.md`](./cloud/README.md).

## WiZ concert lights (desktop)

The computer and bulbs must be on the same local network. In the WiZ app, enable **Settings → Security → Allow local communication**. Choose **Lights** from the library or studio, discover and select the bulbs once, then arm concert sync. The saved global rig follows every song and waits in dim standby between tracks. Timbrel uses WiZ's local UDP protocol on port `38899`; it does not use the WiZ cloud. Stopping the show restores the state captured when each bulb was discovered.

## How it's put together

| Path            | What it is                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `apps/studio`   | The web studio — React, TanStack Router, Web Audio                                             |
| `apps/api`      | The studio's API — Bun, Elysia, Postgres; sign-in, billing, uploads and separation jobs        |
| `apps/web`      | [timbrel.de](https://timbrel.de) — Astro site on Cloudflare Workers                            |
| `apps/desktop`  | The desktop app — Electron, React, Tailwind, Web Audio                                         |
| `cloud`         | Separation and song analysis on Modal GPUs, used by the web studio and optionally by desktop   |
| `sidecar`       | The desktop app's local separation engine — Python, Demucs, librosa                            |
| `packages/core` | Shared TypeScript types and plan details                                                       |
| `packages/ui`   | Shared UI utilities                                                                            |
| `deploy`        | Docker Compose setup for the API, and the old-domain redirect                                  |

### Separation models

| Where          | Model                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| Web and Modal  | MVSep Mega 53 (BS-RoFormer) for the main split                                                            |
|                | MDX23C DrumSep for cymbals, BS-RoFormer for male/female vocals, HTDemucs for lead/rhythm guitar           |
|                | [Beat This!](https://github.com/CPJKU/beat_this) for beats; chords, key and sections are our own analysis |
| Desktop, local | Demucs `htdemucs_6s`                                                                                      |

Standing on excellent open-source shoulders: [Music Source Separation Training](https://github.com/ZFTurbo/Music-Source-Separation-Training), [Demucs](https://github.com/adefossez/demucs), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [LRCLIB](https://lrclib.net), [SoundTouch](https://codeberg.org/soundtouch/soundtouch), [Electron](https://www.electronjs.org).

## License

[MIT](./LICENSE) © Sammit Badodekar
