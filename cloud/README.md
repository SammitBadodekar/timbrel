# Optional Modal instrument separation

The desktop **Instruments** panel supports local Demucs and a private Modal deployment. The guitar preset extracts vocals, drums, bass, acoustic guitar, electric guitar, and piano, plus a derived **Other** remainder. All 53 trained categories, plus six derived stems (cymbals, male/female vocals, lead/rhythm guitar, reeds), are searchable; select up to 12 per pass. Songs may be up to 10 minutes and 100 MiB.

Playback, mute/solo, routing, lights, and export use the active project's stems. Reprocessing preserves the original audio and local six-stem files. **Restore six stems** returns to the saved local project when one exists. Changing the selection creates another cached variant. Existing imports are not automatically reprocessed.

## Deploy and connect

Install the [Modal CLI](https://modal.com/docs/guide) and sign into the intended workspace. From the repository root:

```sh
MODAL_PROFILE=badodekarsammit modal deploy cloud/modal_app.py
```

The build installs separate cloud dependencies and downloads the checkpoint and matching configuration with SHA-256 verification. It does not change the local Demucs environment. Use the HTTPS `.modal.run` endpoint printed by deployment in the desktop connection settings.

Create a workspace **proxy token**, not an API token, through Modal settings or `modal workspace proxy-tokens create`. Enter its `wk-` ID and `ws-` secret in **Instruments → Modal GPU → Connection settings**, then choose **Save and test connection**. Timbrel encrypts the token with Electron's OS credential storage; it is not returned to the renderer after saving. Changing the endpoint clears the old credential binding. Do not commit tokens.

For scripted local setup, a mode-0600 `cloud/.connection.json` may contain `endpoint`, `Modal-Key`, and `Modal-Secret`. This path is gitignored and excluded from Modal's Python source mount. After testing, the repository's Electron executable can run `cloud/connect-desktop.cjs cloud/.connection.json`; that helper encrypts the token into Timbrel's settings and deletes the plaintext file.

## Staying within free credit

In the intended workspace's **Usage & billing → Usage limit**, set a **$30 usage limit** and keep the **$0 spend limit**. Usage limits measure gross usage before credits; spend limits measure paid usage after credits. The application cannot set or authoritatively enforce your workspace's billing settings. [Modal budgets](https://modal.com/docs/guide/budgets)

The deployment uses one L4 at a time, no warm GPU, no automatic GPU retry, and a 15-minute execution timeout. Each GPU container stops after its job. Upload/status/download requests use a small separate CPU service. Model files are baked into the image once. Selecting fewer output categories avoids unnecessary output-head computation, but the full model still loads for each GPU invocation.

At the published September 2026 rate, L4 GPU time is approximately $0.80/hour, plus CPU and memory. Check current rates and remaining credits in Modal; do not interpret $30 as a guaranteed number of songs. [Modal pricing](https://modal.com/pricing)

Downloadable results are removed opportunistically after 24 hours when another upload arrives. Modal Volume storage can accrue charges beyond workload caps; the current free storage allowance is 1 TiB/month. Timbrel's short-lived stem cache is normally far below that allowance. Modal's retained function inputs and logs follow its own retention policy. Deleting a song locally does not immediately remove retained cloud inputs.

## Model and mixing behavior

The service uses the [MVSep Mega 53-stem release](https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/tag/v1.0.21) with `msst==0.1.0` and `torch==2.11.0`. `engine.py` adapts MSST's pinned internals to select trained `active_stem_ids`, retaining all 53 checkpoint heads and the released 20-second inference context. Review that adapter when upgrading MSST. It operates on the original mixture in one separation stage.

### Second-stage stems

Six picker entries are not Mega 53 heads. They are derived in [`refiners.py`](./refiners.py) and catalog fields (`refine`, `sum`):

| Stem | How it is made | Model |
|---|---|---|
| Cymbals | DrumSep on the Mega 53 `drums` stem; ride + crash | MDX23C DrumSep (aufr33 & jarredou) |
| Male / Female vocals | Split of the Mega 53 `vocals` stem | BS-RoFormer male/female (aufr33) |
| Lead / Rhythm guitar (beta) | Split of the Mega 53 `guitar` stem | HTDemucs4 lead/rhythm (Dry Paint Dealer Undr) |
| Reeds | Sum of saxophone, clarinet, oboe and bassoon heads | — |

A refiner runs once per job however many of its outputs are selected; hidden source heads (for example `drums` for cymbals) are computed but not returned, so **Other** stays the mix minus the selected outputs. Catalog `conflicts` reject sibling overlaps such as male vocals with lead vocals. Checkpoints come from pinned Hugging Face revisions with SHA-256 checks in [`download.py`](./download.py); the web worker keeps all three resident. Jobs that use a refiner add its version to the job key and a `refiners` list to the manifest; Mega 53-only selections keep their previous keys and manifests.

Model choices, from local tests on Mega 53 stems of a full song: the aufr33 male/female model beat Sucial's chorus model on a synthetic duet test (male/female SDR 21/17 dB simultaneous and 32/29 dB alternating, against 19/15 and 13/10). The two community lead/rhythm models (HTDemucs and listra92's Mel-RoFormer) agree only moderately and neither has a published benchmark, hence the beta label.

Several categories overlap, such as guitar/acoustic guitar and vocals/lead vocals. The picker replaces conflicting parent/child categories, and the server rejects invalid selections. **Other** is the original decoded mixture minus the selected estimates, not a trained output of this checkpoint. It may contain leakage or cancellation. A common gain prevents individual FLAC clipping while keeping the neutral sum equal to the original mixture at that gain. Do not sum all 53 categories together.

Outputs are stereo 44.1 kHz, 24-bit FLAC. Separation quality depends on the recording and instrument; use songs containing both guitar types to assess leakage, missing notes, and tone before judging suitability.

## Recovery and verification

Identical audio, model version, and instrument selections map to the same remote job. Reconnect by explicitly choosing **Separate on Modal** again after a connection failure; a running job is reused. Complete local results require no network transfer or GPU. Failed jobs require an explicit retry. Incomplete downloads never replace existing stems; each downloaded FLAC is checked against its byte count and SHA-256 digest.

Submission uses an atomic reservation to avoid duplicate GPU calls during concurrent requests or deployment changes. If a submission's outcome is ambiguous, it fails closed. Inspect the Modal job before clearing its `("submitting", job_id)` reservation from `timbrel-separation-jobs` and retrying. Do not clear a reservation while its GPU call is still running.

```sh
# Pure contract/audio tests; no GPU or network.
sidecar/.venv/bin/python -m unittest cloud.test_engine -v

# One real GPU job with a synthetic 8-second fixture, or reuse its cached result.
sidecar/.venv/bin/python -m cloud.smoke cloud/.connection.json
```

The smoke test verifies authentication, rejects overlapping categories before GPU submission, downloads seven stems, checks hashes/alignment/finiteness, reconstructs the neutral mix, and confirms cache reuse. It verifies the integration, not perceptual separation quality.

## Web job

Timbrel Studio uses a separate proxy-authenticated `web_api` endpoint and a reusable `WebSeparator` GPU class. The desktop `separate` function and `/jobs` endpoint retain their single-use L4 behaviour. Deploy both from the repository root with:

```sh
modal deploy cloud/modal_app.py
```

Create the Modal secrets `timbrel-r2` (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`) and `timbrel-callback` (`CALLBACK_SECRET`). The R2 credentials need read access to uploads and write access to separation outputs. Keep `CALLBACK_SECRET` identical to the API's verifier secret. R2 uses the S3 endpoint `https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com`.

Use the deployment URL for **web_api**, with `Modal-Key` and `Modal-Secret` proxy-token headers. Its contract is:

- `POST /web/jobs` with `{separationId, inputKey, stems, outputPrefix, callbackUrl}` returns `{callId}`. Input is `uploads/{userId}/{songId}/source`; output prefix is `separations/{songId}/{separationId}`. Selections are validated before spawning; songs exceeding 600 seconds or 100 MiB are rejected by the worker.
- `GET /web/jobs/{callId}` returns `{status: "running"|"done"|"error"}`. It polls the Modal call without waiting for completion.
- Callbacks POST the exact `ModalCallback` JSON in [the cross-component contract](../docs/web-studio/contract.md). `X-Timbrel-Timestamp` is Unix seconds; `X-Timbrel-Signature` is `sha256=` plus the HMAC-SHA256 hex digest of `timestamp + "." + rawBody`, keyed by `CALLBACK_SECRET`. Progress is overall 0–1, best effort and at least two seconds apart. Terminal callbacks get one initial attempt plus five retries, with 1/2/4/8/16-second backoff and a fresh signed timestamp each attempt. The API checks the 300-second timestamp window.

The worker writes stereo 48 kHz Opus 160 kbps `stream/{kind}.webm`, stereo 44.1 kHz 24-bit `flac/{kind}.flac`, `peaks.json` (2000 buckets), `analysis.json` and finally `result.json`. Both manifests use the camelCase shared contracts; `result.stems` is a list including `other`. Each stem is encoded by a separate, single-threaded ffmpeg process, using in-memory float PCM and ffmpeg's native 44.1 → 48 kHz resampler. Streams upload concurrently; boto3 TransferConfig enables 8 MiB multipart uploads with four parts per stem and a 64-connection HTTP pool. Analysis runs concurrently with stream encoding/uploads.

**GPU/CPU split (default, `TIMBREL_WEB_SPLIT=1`).** `WebSeparator` (GPU) only downloads, decodes, separates and writes the final 24-bit FLAC stems plus `handoff.json` to the `timbrel-web-work` Volume, then spawns `WebFinisher` (CPU, no GPU) and returns, so the GPU is released after model work. The finisher rebuilds the mix as the sum of the stems divided by `mixGain`, encodes the Opus streams, runs analysis (Beat This on CPU), uploads, sends callbacks and deletes the job folder. A separation failure on the GPU sends the error callback and removes the folder; a finisher failure sends the error callback (refund). `GET /web/jobs/{callId}` reports the GPU call, so it can say `done` while the finisher is still working; callbacks remain the source of truth. `TIMBREL_WEB_SPLIT=0` restores the single-container job.

`done` is sent as soon as every stream plus `peaks.json`, `analysis.json` and `result.json` is in R2. FLAC uploads then continue in the finisher; FLAC keys may lag `done`. Post-done FLAC upload failures are logged without sending a contradictory error/refund callback. FLACs are written on the GPU before `done` (they are the handoff), so `encodeFlac` is non-zero in the done manifest; `uploadFlac` is refreshed after exports finish. `processingSeconds` is wall-clock time from the GPU job start to playback readiness, including the finisher's start-up.

Analysis failures leave unavailable fields null or empty rather than failing separation. Beat This `Audio2Beats` uses GPU inference and a SHA-256-verified `final0` checkpoint baked into the image; librosa is the fallback. Key and chords use harmonic stems, excluding vocals, percussion and the unclassified remainder; bass chroma reinforces chord roots.

Tuning is estimated once on harmonic stems and shared across both chromagrams (semitone estimate × 3 for the 36-bin/octave CQT). Low-register bass chroma supports roots; adjacent-bin leakage suppression, cosine templates, simple mappings for six/add9 voicings and a root-aware Viterbi prior stabilise chord labels.

Sections pool chroma, MFCCs and stem activity on downbeats, minimise within-section variance with roughly twelve-bar target lengths, and enforce eight-bar minimums on full songs. Short clips use an eight-second minimum. Centred feature similarity assigns recurring letters to repeated material.

Web capacity can be configured in the deployment shell with `TIMBREL_WEB_GPU` (default `L40S`), `TIMBREL_WEB_MIN_CONTAINERS` (`0`), `TIMBREL_WEB_MAX_CONTAINERS` (`4`), and `TIMBREL_WEB_SCALEDOWN_WINDOW` (default `2` seconds: no paid idle time; a warm worker is opt-in). `TIMBREL_WEB_BATCH_SIZE` defaults to `4` for 20-second chunks; tune it against actual peak VRAM for twelve selected heads on the 48 GB GPU (halve it on a 24 GB L4). `TIMBREL_WEB_NUM_OVERLAP` defaults to `2`, the released value; `1` roughly halves separation compute at some cost at chunk seams, so compare by ear before using it. It never raises the overlap above the release. Models and a small warm-up forward pass run once in `@modal.enter(snap=True)`, with CPU/GPU memory snapshots enabled; subsequent jobs reuse both models. No automatic GPU job retries are enabled.

### Cost levers to measure before choosing defaults

Measured 2026-12-01 on L40S, split mode, with [`pool_smoke.py`](./pool_smoke.py) (it calls `WebSeparator.run` through the Modal SDK, so it needs no proxy token, and it receives the signed callbacks through a cloudflared quick tunnel):

| Job | GPU wait | GPU busy (restore → handoff) | separate | CPU finisher | Result |
|---|---|---|---|---|---|
| 45 s clip, 6 stems incl. all three refiners, first start | ~30 s (snapshot created) | ~30 s | 22.8 s | ~50 s | done, 8/8 callbacks signed |
| 4:32 song, 5 stems | **287 s queue** | ~30 s | 16.8 s | ~55 s (analyse 19.6 s, encode 8.2 s) | done, 5/5 callbacks signed |

Estimated: about $0.02 per full song (about 35 s of L40S at $0.000542/s, plus about $0.002 of CPU). Queue time is not billed, but the 287 s wait for an L40S is what users would feel. A GPU fallback list (`gpu=["L40S", "L4"]`) needs testing first, because the GPU snapshot is tied to the GPU type.

Still not benchmarked: (1) separation time on `L4` versus `L40S` (L4 is 2.4× cheaper per second, so it wins if it is less than 2.4× slower), (2) overlap 1 versus 2 by ear.

### Several workspaces

[`deploy-pool.sh`](./deploy-pool.sh) deploys this app to several Modal profiles. Each workspace needs the same `timbrel-r2` and `timbrel-callback` secrets, its own proxy token, and a usage limit in its billing settings. The API's `MODAL_BACKENDS` (see `apps/api/.env.example`) lists each workspace's `web_api` URL and token; jobs rotate between them, a workspace that refuses submission (5xx, 402, 429, unreachable — for example after its usage limit) cools down for ten minutes, and status polls go to the workspace that ran the job. Submissions that time out are not retried on another workspace, because the first one may already be running.

`result.json` adds `timings`: `download`, `decode`, `separate`, `analyse`, `encodeStream`, `uploadStream`, `encodeFlac`, `uploadFlac`. These are **wall-clock phase durations**, not sums of per-stem CPU/transfer time. Analysis overlaps stream work, so phase durations must not be added to infer total latency. `uploadStream` includes streams, peaks and analysis metadata; result-manifest uploads and callback delivery are excluded. FP16 autocast is required by MSST's complex RoFormer operations (BF16 `view_as_complex` is unsupported). Encoding/transfer timings from the previous summed-worker-time instrumentation are not directly comparable to the new phase durations.

CPU verification (no network or model downloads; separation/R2/callbacks are mocked, codecs run locally):

```sh
sidecar/.venv/bin/python -m unittest cloud.test_engine cloud.test_analysis -v
```

Dependencies were installed and imported in a scratch Python 3.11 environment with Torch 2.11.0, NumPy 2.4.6, Beat This 1.1.0, torchaudio 2.11.0 and boto3 1.43.113. The tests check desktop FLAC byte compatibility, model reuse/config isolation, callback signatures/throttling/retries, the full WebM/FLAC/output layout, synthetic chord coverage/tempo/key and section repetition. Real six-head FP16 GPU jobs and R2 exports are covered by the Yellow benchmark; twelve-head quality/VRAM and live API callback acceptance remain separate smoke checks.
