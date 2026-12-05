"""Web job I/O and signed callbacks, kept independent of the Modal runtime."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import subprocess
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

from cloud.contracts import MAX_AUDIO_BYTES, MODEL_VERSION, validate_stems

LOG = logging.getLogger(__name__)


def validate_web_job(payload):
    if not isinstance(payload, dict):
        raise ValueError("Invalid job request.")
    fields = ("separationId", "inputKey", "outputPrefix", "callbackUrl")
    if any(not isinstance(payload.get(k), str) or not payload[k] for k in fields):
        raise ValueError("Missing job details.")
    selected = validate_stems(payload.get("stems"))
    source, output = payload["inputKey"].split("/"), payload["outputPrefix"].split("/")
    if (len(source) != 4 or source[0] != "uploads" or source[3] != "source" or
            len(output) != 3 or output[0] != "separations" or output[1] != source[2] or output[2] != payload["separationId"] or
            any(part in ("", ".", "..") for part in source + output)):
        raise ValueError("Invalid audio storage location.")
    url = urlsplit(payload["callbackUrl"])
    if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password or url.fragment:
        raise ValueError("Invalid callback address.")
    return {**{key: payload[key] for key in fields}, "stems": selected}


def callback_headers(raw_body: bytes, secret: str, timestamp: int) -> dict:
    stamp = str(timestamp)
    digest = hmac.new(secret.encode(), stamp.encode() + b"." + raw_body, hashlib.sha256).hexdigest()
    return {"Content-Type": "application/json", "X-Timbrel-Signature": "sha256=" + digest, "X-Timbrel-Timestamp": stamp}


class Callbacks:
    def __init__(self, url, secret):
        self.url, self.secret = url, secret
        self.last_progress = float("-inf")
        self.progress_value = 0.0
        self.lock = threading.Lock()

    def send(self, payload, retries=5):
        body = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
        for attempt in range(retries + 1):
            # Re-sign every attempt so backoff cannot leave an expired timestamp.
            request = urllib.request.Request(self.url, data=body, headers=callback_headers(body, self.secret, int(time.time())), method="POST")
            try:
                with urllib.request.urlopen(request, timeout=2 if payload["type"] == "progress" else 10) as response:
                    if not 200 <= response.status < 300:
                        raise RuntimeError("Callback was not accepted")
                return
            except Exception:
                if attempt == retries:
                    raise RuntimeError("Could not deliver the job update. Please check the song status.") from None
                time.sleep(min(2 ** attempt, 16))

    def progress(self, stage, value, message):
        with self.lock:
            now = time.monotonic()
            if now - self.last_progress < 2:
                return
            self.last_progress = now
            self.progress_value = max(self.progress_value, min(1.0, max(0.0, float(value))))
            try:
                self.send({"type": "progress", "stage": stage, "progress": self.progress_value, "message": message}, retries=0)
            except Exception:
                LOG.warning("Progress callback unavailable")


def result_manifest(sources, sr, mix, gain, elapsed, timings):
    from cloud.engine import refiner_manifest

    return {"version": 1, "model": MODEL_VERSION, "durationSec": mix.shape[-1] / sr,
            "sampleRate": int(sr), "mixGain": float(gain), "stems": list(sources),
            "processingSeconds": round(elapsed, 2), "timings": {key: round(value, 3) for key, value in timings.items()},
            **refiner_manifest([kind for kind in sources if kind != "other"])}


def r2_client():
    import boto3
    from botocore.config import Config

    return boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"], aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
                        region_name="auto", config=Config(max_pool_connections=64, retries={"mode": "standard", "max_attempts": 3}))


def transfer_config():
    from boto3.s3.transfer import TransferConfig

    return TransferConfig(multipart_threshold=8 * 1024**2, multipart_chunksize=8 * 1024**2,
                          max_concurrency=4, use_threads=True)


def encode_stream(path, values, sr):
    """One ffmpeg process per stem; float PCM avoids an intermediate WAV.

    Opus always runs at 48 kHz. ffmpeg's native resampler is faster than a
    separate Python resample/copy. Limit each process to one CPU thread so
    concurrent stems do not oversubscribe the worker. Encoder complexity 6
    (default 10) roughly halves encode time; at 160 kbps the difference is
    inaudible, and these streams are for playback (FLAC is the export).
    """
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-threads", "1",
                    "-f", "f32le", "-ar", str(sr), "-ac", "2", "-i", "pipe:0",
                    "-ar", "48000", "-c:a", "libopus", "-b:a", "160k", "-compression_level", "6",
                    "-application", "audio", "-threads", "1", "-f", "webm", str(path)],
                   input=values.T.astype("<f4").tobytes(), capture_output=True, check=True, timeout=120)


TIMING_KEYS = ("download", "decode", "beats", "separate", "analyse", "encodeStream", "uploadStream", "encodeFlac", "uploadFlac")
HANDOFF = "handoff.json"
FRIENDLY_ERRORS = {"Cloud separation supports songs up to 10 minutes.", "Audio is too long or contains invalid samples.",
                   "Audio must be smaller than 100 MB."}


class _Timer:
    def __init__(self, separation_id, timings=None):
        self.separation_id = separation_id
        self.timings = dict(timings) if timings else {key: 0.0 for key in TIMING_KEYS}

    def __call__(self, stage, function, *args, **kwargs):
        before = time.monotonic()
        try:
            return function(*args, **kwargs)
        finally:
            elapsed = time.monotonic() - before
            self.timings[stage] += elapsed
            LOG.info("Web job %s %s %.3fs", self.separation_id, stage, elapsed)


def _fail(callbacks, payload, error):
    LOG.exception("Web job %s failed", payload["separationId"])
    message = str(error) if isinstance(error, ValueError) and str(error) in FRIENDLY_ERRORS else \
        "We couldn't process this song. Please try another audio file or try again later."
    callbacks.send({"type": "error", "message": message})
    raise RuntimeError(message) from None


def segment_parts(duration_sec, fanout, min_segment_sec):
    """How many containers share one song: at most ``fanout``, each at least ``min_segment_sec`` long."""
    if fanout <= 1 or duration_sec < 2 * min_segment_sec:
        return 1
    return max(1, min(int(fanout), int(duration_sec // min_segment_sec)))


def separate_segment(mix_bytes, channels, sr, stems, separator, *, batch_size=4, num_overlap=2, refiners=None):
    """Remote half of a split job: separate one padded segment, no ``other``/gain.

    Input is float32 PCM bytes on the coordinator's own decode grid, so the
    stitched stems stay sample-aligned. Output stems travel as int16 + scale.
    """
    from cloud.engine import quantise, separate_decoded
    import numpy as np

    mix = np.frombuffer(mix_bytes, dtype="<f4").reshape(channels, -1)
    started = time.monotonic()
    sources, _, _, _ = separate_decoded(mix, sr, stems, lambda *args: None, separator=separator, batch_size=batch_size,
                                        num_overlap=num_overlap, amp=True, refiners=refiners, complete=False)
    return {"stems": {kind: quantise(values) for kind, values in sources.items()}, "seconds": time.monotonic() - started}


def publish_web_job(payload, folder, separator, beat_model, *, batch_size=4, num_overlap=2, refiners=None,
                    parts=1, segment_runner=None, worker=None):
    """GPU coordinator: everything up to playable stems.

    download -> decode -> [beat grid on the mix | separation, optionally split
    across ``parts`` containers through ``segment_runner``] -> stitch -> per-stem
    Opus encode + upload (pipelined) and the FLAC hand-off -> ``done`` with a
    beats-only analysis and ``analysisPending``. Chords, key, sections and the
    FLAC uploads follow from ``finish_analysis_job`` on a CPU container.
    """
    from cloud.analysis import beat_analysis
    from cloud.engine import complete_mix, decode_file, dequantise, peaks, plan_segments, separate_decoded, stitch_segments
    import numpy as np
    import soundfile as sf

    payload = validate_web_job(payload)
    callbacks = Callbacks(payload["callbackUrl"], os.environ["CALLBACK_SECRET"])
    started_at, timed = time.time(), _Timer(payload["separationId"])
    elapsed = lambda: time.time() - started_at

    def report(stage, value, message):
        callbacks.progress("separating", .12 + .5 * value if stage == "separating" else .12, message)

    try:
        client = r2_client()
        transfer = transfer_config()
        bucket, prefix = os.environ["R2_BUCKET"], payload["outputPrefix"]
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        source = folder / "input.audio"
        callbacks.progress("downloading", 0, "Downloading your song")

        def download():
            size = client.head_object(Bucket=bucket, Key=payload["inputKey"])["ContentLength"]
            if not 0 < size <= MAX_AUDIO_BYTES:
                raise ValueError("Audio must be smaller than 100 MB.")
            client.download_file(bucket, payload["inputKey"], str(source), Config=transfer)
            if not 0 < source.stat().st_size <= MAX_AUDIO_BYTES:
                raise ValueError("Audio must be smaller than 100 MB.")

        timed("download", download)
        mix, sr = timed("decode", decode_file, source, report)
        source.unlink(missing_ok=True)
        samples = mix.shape[-1]
        count = parts(samples / sr) if callable(parts) else parts
        plan = plan_segments(samples, sr, count if segment_runner is not None else 1)

        with ThreadPoolExecutor(max_workers=16) as pool:

            def separate():
                if len(plan) == 1:
                    sources, _, _, _ = separate_decoded(mix, sr, payload["stems"], report, separator=separator, batch_size=batch_size,
                                                        num_overlap=num_overlap, amp=True, refiners=refiners, complete=False)
                    return sources
                remote = [pool.submit(segment_runner, np.ascontiguousarray(mix[:, a:b]).astype("<f4").tobytes(), mix.shape[0], sr, payload["stems"])
                          for a, b, _, _ in plan[1:]]
                a, b = plan[0][:2]
                first, _, _, _ = separate_decoded(np.ascontiguousarray(mix[:, a:b]), sr, payload["stems"], report, separator=separator,
                                                  batch_size=batch_size, num_overlap=num_overlap, amp=True, refiners=refiners, complete=False)
                segments = [first]
                for (a, b, _, _), future in zip(plan[1:], remote):
                    try:
                        done = future.result()
                        segments.append({kind: dequantise(scale, data, mix.shape[0]) for kind, (scale, data) in done["stems"].items()})
                    except Exception:
                        # A lost segment container must not fail the song: redo it here.
                        LOG.exception("Web job %s segment failed remotely; separating it locally", payload["separationId"])
                        local, _, _, _ = separate_decoded(np.ascontiguousarray(mix[:, a:b]), sr, payload["stems"], lambda *args: None,
                                                          separator=separator, batch_size=batch_size, num_overlap=num_overlap, amp=True,
                                                          refiners=refiners, complete=False)
                        segments.append(local)
                return stitch_segments(segments, plan, samples, sr)

            stitched = timed("separate", separate)
            # Beat grid on the GPU while the CPUs encode stems. Not concurrent with
            # separation: both models toggle PyTorch's process-wide attention-kernel flags.
            beats_future = pool.submit(timed, "beats", beat_analysis, mix, sr, beat_model=beat_model)
            sources, gain = complete_mix(mix, stitched)
            del stitched
            callbacks.progress("encoding", .63, "Preparing your stems")

            def upload(path, key, mime):
                client.upload_file(str(path), bucket, prefix + "/" + key, ExtraArgs={"ContentType": mime}, Config=transfer)

            def write_json(name, value):
                path = folder / name
                path.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False))
                upload(path, name, "application/json")

            def stream(kind, values):
                path = folder / f"{kind}.webm"
                encode_stream(path, values, sr)
                upload(path, f"stream/{kind}.webm", "audio/webm")
                path.unlink(missing_ok=True)

            # Each stem uploads as soon as it is encoded, with every CPU on the streams.
            streams = [pool.submit(stream, kind, values) for kind, values in sources.items()]
            peak_data = {"version": 1, "buckets": 2000, "durationSec": samples / sr,
                         "stems": {kind: peaks(values) for kind, values in sources.items()}}
            timed("encodeStream", lambda: [future.result() for future in streams])
            timed("uploadStream", write_json, "peaks.json", peak_data)
            beats = beats_future.result()
            timed("uploadStream", write_json, "analysis.json", beats)
            timings = {**timed.timings, "parts": float(len(plan))}
            result = result_manifest(sources, sr, mix, gain, elapsed(), timings)
            if worker:
                result["worker"] = worker
            write_json("result.json", result)
            LOG.info("Web job %s playback ready %s total %.3fs", payload["separationId"], result["timings"], elapsed())
            callbacks.send({"type": "done", "result": result, "analysis": beats, "analysisPending": True})
            # The FLAC hand-off for the CPU follow-up is written only after playback is ready.
            flacs = [pool.submit(sf.write, folder / f"{kind}.flac", values.T, sr, subtype="PCM_24", format="FLAC")
                     for kind, values in sources.items()]
            timed("encodeFlac", lambda: [future.result() for future in flacs])
        handoff = {"payload": payload, "sampleRate": int(sr), "mixGain": float(gain), "stems": list(sources),
                   "startedAt": started_at, "timings": timed.timings, "beats": beats, "result": result}
        (folder / HANDOFF).write_text(json.dumps(handoff))
        return handoff
    except Exception as error:
        _fail(callbacks, payload, error)


def finish_analysis_job(folder, beat_model=None):
    """CPU follow-up after ``done``: chords, key and sections, then FLAC exports.

    The song is already playable, so nothing here may fail it: errors are
    logged, and the ``analysis`` callback always goes out (beats-only at worst)
    so the studio stops waiting for it.
    """
    from cloud.analysis import analyse
    import numpy as np
    import soundfile as sf

    folder = Path(folder)
    handoff = json.loads((folder / HANDOFF).read_text())
    payload, sr, gain, beats = handoff["payload"], handoff["sampleRate"], handoff["mixGain"], handoff["beats"]
    callbacks = Callbacks(payload["callbackUrl"], os.environ["CALLBACK_SECRET"])
    timed = _Timer(payload["separationId"], handoff["timings"])
    client = r2_client()
    transfer = transfer_config()
    bucket, prefix = os.environ["R2_BUCKET"], payload["outputPrefix"]

    def upload(path, key, mime):
        client.upload_file(str(path), bucket, prefix + "/" + key, ExtraArgs={"ContentType": mime}, Config=transfer)

    def write_json(name, value):
        path = folder / name
        path.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False))
        upload(path, name, "application/json")

    analysis = beats
    with ThreadPoolExecutor(max_workers=8) as pool:
        flacs = [pool.submit(upload, folder / f"{kind}.flac", f"flac/{kind}.flac", "audio/flac") for kind in handoff["stems"]]
        try:
            sources = {kind: np.ascontiguousarray(sf.read(folder / f"{kind}.flac", dtype="float32", always_2d=True)[0].T)
                       for kind in handoff["stems"]}
            mix = sum(sources.values()) / gain
            # Reuse the GPU beat grid; if it came back empty, try again on the CPU.
            analysis = timed("analyse", analyse, mix, sources, sr, beat_model=beat_model,
                             beats=beats if beats.get("beatTimes") else None)
            write_json("analysis.json", analysis)
        except Exception:
            LOG.exception("Web job %s analysis failed after playback was ready", payload["separationId"])
        try:
            callbacks.send({"type": "analysis", "analysis": analysis})
        except Exception:
            LOG.warning("Web job %s analysis callback unavailable; analysis remains in R2", payload["separationId"])
        try:
            timed("uploadFlac", lambda: [future.result() for future in flacs])
            result = {**handoff["result"], "timings": {key: round(value, 3) for key, value in {**timed.timings, "parts": handoff["result"]["timings"].get("parts", 1)}.items()}}
            write_json("result.json", result)
            LOG.info("Web job %s downloads ready %s", payload["separationId"], result["timings"])
        except Exception:
            LOG.exception("Web job %s FLAC export failed after playback was ready", payload["separationId"])
    return analysis


def run_web_job(payload, folder, separator, beat_model, *, batch_size=4, num_overlap=2, refiners=None):
    """Both halves in one container (tests, and TIMBREL_WEB_SPLIT=0)."""
    publish_web_job(payload, folder, separator, beat_model, batch_size=batch_size, num_overlap=num_overlap, refiners=refiners)
    return finish_analysis_job(folder, beat_model)
