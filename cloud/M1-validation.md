# M1 follow-up validation — 2026-10-14

Deployed dev app: [timbrel-separation](https://modal.com/apps/badodekarsammit/main/deployed/timbrel-separation), profile `badodekarsammit`; L40S, GPU snapshots, FP16 MSST inference. Runtime changes are in `cloud/analysis.py` and `cloud/web_job.py`; tests and documentation also remain under `cloud/`. No commits or git mutations were made.

## Yellow analysis

Fixture: 272.2133 seconds, six Guitarist stems plus `other`. Downloaded prior FLAC outputs from `separations/e2e-yellow/e2e-cold2-1792001092941/` for local iteration. The same analysis was then reproduced by both real deployed jobs. Estimated tuning: **+20 cents**. BPM remains **85.71**, key remains **B major**.

Tuning is estimated once from harmonic stems with `estimate_tuning(..., n_fft=4096)` and passed explicitly to both CQTs. The semitone estimate is multiplied by three for 36 CQT bins/octave; independent automatic estimates had produced inconsistent pitch-class evidence. Bass uses only three octaves; spectral leakage suppression, cosine templates and stronger penalties for changing quality over a held root stabilise labels. Major six/add9 variants map to major and suspended-six variants to sus4, preserving the existing label vocabulary.

Opening progression after the fix: `B@2.20 → F#sus4@18.80 → E@24.34 → B@29.88 → F#@40.92 → E@46.46 → B@52.00`. E is an intentionally simple acceptable label for the extended E harmony.

Each chord line below gives its complete interval in seconds. `N` means no chord.

### Before: chords

```text
   0.00–   2.20  N
   2.20–  13.26  B
  13.26–  18.80  Cmaj7
  18.80–  24.34  Gmaj7
  24.34–  29.88  Esus2
  29.88–  40.92  Cmaj7
  40.92–  46.46  Gmaj7
  46.46–  52.00  Fmaj7
  52.00–  57.52  B
  57.52–  63.06  Gmaj7
  63.06–  68.60  Fmaj7
  68.60–  71.36  B
  71.36–  74.12  Cmaj7
  74.12–  79.66  Gmaj7
  79.66–  83.82  Emaj7
  83.82–  85.20  Fmaj7
  85.20–  87.96  B
  87.96–  90.74  Cmaj7
  90.74–  92.80  Esus2
  92.80–  94.18  G#m
  94.18–  94.88  F#sus2
  94.88–  96.26  Gmaj7
  96.26–  98.34  Esus2
  98.34– 100.40  G#m7
 100.40– 101.78  Gmaj7
 101.78– 103.86  Esus2
 103.86– 105.94  G#m7
 105.94– 107.34  Gmaj7
 107.34– 112.86  Fmaj7
 112.86– 118.38  Cmaj7
 118.38– 123.92  Gmaj7
 123.92– 128.76  Esus2
 128.76– 140.50  Cmaj7
 140.50– 146.04  Gmaj7
 146.04– 148.12  Emaj7
 148.12– 151.58  Fmaj7
 151.58– 154.34  B
 154.34– 157.10  Cmaj7
 157.10– 162.64  Gmaj7
 162.64– 165.42  Emaj7
 165.42– 168.18  Fmaj7
 168.18– 173.70  Cmaj7
 173.70– 175.78  Esus2
 175.78– 177.16  G#m
 177.16– 177.86  F#sus2
 177.86– 179.24  Gmaj7
 179.24– 181.32  Esus2
 181.32– 183.38  G#m7
 183.38– 184.76  Gmaj7
 184.76– 186.84  Esus2
 186.84– 188.92  G#m7
 188.92– 190.30  Gmaj7
 190.30– 194.42  Emaj7
 194.42– 201.36  Cmaj7
 201.36– 206.90  Gmaj7
 206.90– 211.74  Fmaj7
 211.74– 223.50  Cmaj7
 223.50– 229.02  Gmaj7
 229.02– 234.56  Fmaj7
 234.56– 240.10  Cmaj7
 240.10– 245.62  Gmaj7
 245.62– 251.16  Fmaj7
 251.16– 256.76  B
 256.76– 262.38  Gmaj7
 262.38– 263.78  Fmaj7
 263.78– 272.21  N
```

### After: chords (identical cold and warm)

```text
   0.00–   2.20  N
   2.20–  18.80  B
  18.80–  24.34  F#sus4
  24.34–  29.88  E
  29.88–  40.92  B
  40.92–  46.46  F#
  46.46–  52.00  E
  52.00–  57.52  B
  57.52–  63.06  F#
  63.06–  68.60  E
  68.60–  74.12  B
  74.12–  79.66  F#
  79.66–  85.20  E
  85.20–  90.74  B
  90.74–  93.50  E
  93.50–  94.18  G#m
  94.18–  96.26  F#
  96.26–  98.34  E
  98.34–  99.70  G#m
  99.70– 101.78  F#
 101.78– 104.56  E
 104.56– 105.24  G#m
 105.24– 107.34  F#
 107.34– 112.86  E
 112.86– 118.38  B
 118.38– 123.92  F#sus4
 123.92– 129.46  E
 129.46– 140.50  B
 140.50– 146.04  F#
 146.04– 151.58  E
 151.58– 157.10  B
 157.10– 162.64  F#
 162.64– 168.18  E
 168.18– 173.70  B
 173.70– 176.46  E
 176.46– 177.16  G#m
 177.16– 179.24  F#
 179.24– 181.32  E
 181.32– 182.68  G#m
 182.68– 184.76  F#
 184.76– 186.84  E
 186.84– 188.22  G#m
 188.22– 190.30  F#
 190.30– 195.82  E
 195.82– 201.36  Bsus4
 201.36– 206.90  F#sus4
 206.90– 212.44  E
 212.44– 223.50  B
 223.50– 229.02  F#sus4
 229.02– 234.56  E
 234.56– 240.10  B
 240.10– 245.62  F#sus4
 245.62– 251.16  E
 251.16– 256.76  B
 256.76– 262.38  F#sus4
 262.38– 263.78  E
 263.78– 272.21  N
```

### Sections

Before: 19 sections, all A; mostly about 11 seconds. Complete start sequence:

```text
A@0.00 A@13.26 A@24.34 A@40.92 A@52.00 A@63.06 A@74.12 A@90.74 A@107.34 A@118.38 A@129.46 A@140.50 A@151.58 A@162.64 A@173.70 A@190.30 A@223.50 A@240.10 A@251.16
```

After: eight sections, `A B C D B C D E`. All internal boundaries lie on detected downbeats; minimum length is approximately eight bars (22.1 seconds here). Repeated B/C/D labels arise from centred similarity of chroma, MFCCs and stem activity. Labels are structural similarity classes, not asserted lyric-derived verse/chorus names.

```text
   0.00–  24.34  A
  24.34–  90.74  B
  90.74– 112.86  C
 112.86– 134.98  D
 134.98– 173.70  B
 173.70– 195.82  C
 195.82– 248.40  D
 248.40– 272.21  E
```

## Encoding pipeline measurement

Local measurement on the complete 272-second stereo vocal stem, same default Opus encoder quality and 160 kbps target:

- Native 44.1 kHz float PCM → ffmpeg resampling/Opus: **3.342s**, repeat **3.410s**.
- Python `scipy.signal.resample_poly` to 48 kHz → ffmpeg/Opus, including resampling: **3.799s** (0.446s preparation).
- Python librosa/soxr to 48 kHz → ffmpeg/Opus, including resampling: **4.504s** (1.185s preparation).
- ffmpeg resampling without Opus measured **0.817s**, including PCM copies/process overhead; resampling is a minority of total encode cost.

Kept native ffmpeg resampling and default Opus quality, `-application audio`, 48 kHz output, one encoder thread per separate ffmpeg process. Per-stem processes run concurrently. Concurrent R2 uploads use 8 MiB multipart threshold/chunks, four parts per stem and a 64-connection pool.

## Two real deployed benchmarks

The existing `/tmp/timbrel-gpu-e2e.ts` was run twice on the specified original.m4a. The second started immediately after the first Modal call returned, within the warm worker retention window; logs show no second snapshot/model startup. Both calls completed successfully. All 17 expected objects (seven WebM, seven FLAC, three JSON) were verified in each output prefix.

Baseline provided by the orchestrator: wall **239s**, processingSeconds **51.3s**; timings download 1.0, decode 0.9, separate 17.2, analyse 6.8, encode 35.5, upload 60.0. The old encode/upload metrics sum parallel worker time and are not directly comparable with the new elapsed phase metrics. Cold snapshot/startup latency also varies.

### Cold run

- Wall to R2 playback-ready marker, including submission/startup/polling: **119.39s**.
- `processingSeconds`: **34.34s**.
- Output prefix: `separations/e2e-yellow/e2e-m1-followup-cold-1792001820345`.
- Final timings in seconds (FLAC values read from the refreshed manifest):

```json
{
  "download": 1.244,
  "decode": 0.802,
  "separate": 17.215,
  "analyse": 9.632,
  "encodeStream": 8.528,
  "uploadStream": 5.027,
  "encodeFlac": 0.81,
  "uploadFlac": 6.26
}
```

### Warm run

- Wall to R2 playback-ready marker, including submission/startup/polling: **42.616s**.
- `processingSeconds`: **37.71s**.
- Output prefix: `separations/e2e-yellow/e2e-m1-followup-warm-1792001970684`.
- Final timings in seconds (FLAC values read from the refreshed manifest):

```json
{
  "download": 1.261,
  "decode": 0.806,
  "separate": 16.916,
  "analyse": 10.62,
  "encodeStream": 9.658,
  "uploadStream": 8.607,
  "encodeFlac": 0.817,
  "uploadFlac": 27.447
}
```

Cold worker log: playback marker at 35.399s after job entry; downloads ready at 43.203s (**7.804s later**). Warm: playback marker at 38.399s; downloads ready at 67.431s (**29.032s later**). `processingSeconds` excludes result-manifest upload; phase timers overlap analysis and do not sum to total elapsed time.

`done` delivery begins after every WebM, peaks, analysis and the initial result manifest exists. FLACs encode/upload afterwards in the same Modal call. The initial manifest has zero FLAC times; it is refreshed after export. No `flacPending` field was introduced. `processingSeconds` stays the time to playback preparation, and the callback receives that original manifest.

The benchmark deliberately uses `http://127.0.0.1:9/cb`, so callback acceptance was not exercised. Expected progress/done-delivery warnings occurred; retries ran concurrently with exports, and both function calls still returned successfully. Signatures/retries and playback-before-FLAC ordering are covered in tests. Current deployment logs show no crash loop or inference exception. Historical pre-deploy logs contain an earlier callback-delivery exception and are not failures of these runs.

## Tests

Command:

```sh
sidecar/.venv/bin/python -m unittest cloud.test_engine cloud.test_analysis -v
```

```text
Ran 25 tests in 8.652s

OK
```

Tests include the original synthetic C–Am–F–G progression, all supported chord qualities, a +20-cent shifted progression, a sixteen-bar A–B–A–B fixture with a shared positive feature floor, downbeat-aligned sections, desktop FLAC compatibility, callback signatures/retries, WebM codec/channel validation, done-before-FLAC availability and preserving success if a later FLAC export fails. One benign librosa short-fixture FFT warning is emitted.

## Remaining bottlenecks and limits

Warm playback is now dominated by approximately 17 seconds of GPU separation, then 9–10 seconds of parallel Opus encoding and variable R2 stream transfer (5–9 seconds). Cold startup/snapshot creation adds approximately 80 seconds in this run. FLAC transfer remains variable (6.260s versus 27.447s) but no longer delays playback readiness. Section labels and chord extensions remain heuristic; no manual verse/chorus or full chord-ground-truth annotation is claimed. Twelve-head VRAM/quality and live API callback acceptance were not part of these six-head benchmarks.

API references checked after Context7 returned its monthly-quota error: [librosa tuning units](https://librosa.org/doc/0.11.0/generated/librosa.feature.chroma_cqt.html), [estimate_tuning](https://librosa.org/doc/0.11.0/generated/librosa.estimate_tuning.html), [boto3 transfer configuration](https://docs.aws.amazon.com/boto3/latest/guide/s3.html).
