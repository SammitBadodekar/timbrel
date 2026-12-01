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
    concurrent stems do not oversubscribe the worker.
    """
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-threads", "1",
                    "-f", "f32le", "-ar", str(sr), "-ac", "2", "-i", "pipe:0",
                    "-ar", "48000", "-c:a", "libopus", "-b:a", "160k",
                    "-application", "audio", "-threads", "1", "-f", "webm", str(path)],
                   input=values.T.astype("<f4").tobytes(), capture_output=True, check=True, timeout=120)


TIMING_KEYS = ("download", "decode", "separate", "analyse", "encodeStream", "uploadStream", "encodeFlac", "uploadFlac")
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


def separate_web_job(payload, folder, separator, *, batch_size=4, num_overlap=2, refiners=None):
    """GPU half: download, decode, separate, write final 24-bit FLAC stems.

    Everything after this runs on a CPU container (``finish_web_job``), so
    the GPU is billed only for model work. ``folder`` must be readable by the
    finisher (a shared Modal Volume in production). Returns the handoff.
    """
    from cloud.engine import decode_file, separate_decoded
    import soundfile as sf

    payload = validate_web_job(payload)
    callbacks = Callbacks(payload["callbackUrl"], os.environ["CALLBACK_SECRET"])
    started_at, timed = time.time(), _Timer(payload["separationId"])

    def report(stage, value, message):
        callbacks.progress("separating", .12 + .5 * value if stage == "separating" else .12, message)

    try:
        client = r2_client()
        bucket = os.environ["R2_BUCKET"]
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        source = folder / "input.audio"
        callbacks.progress("downloading", 0, "Downloading your song")

        def download():
            size = client.head_object(Bucket=bucket, Key=payload["inputKey"])["ContentLength"]
            if not 0 < size <= MAX_AUDIO_BYTES:
                raise ValueError("Audio must be smaller than 100 MB.")
            client.download_file(bucket, payload["inputKey"], str(source))
            if not 0 < source.stat().st_size <= MAX_AUDIO_BYTES:
                raise ValueError("Audio must be smaller than 100 MB.")

        timed("download", download)
        mix, sr = timed("decode", decode_file, source, report)
        source.unlink(missing_ok=True)
        sources, sr, mix, gain = timed("separate", separate_decoded, mix, sr, payload["stems"], report,
                                       separator=separator, batch_size=batch_size, num_overlap=num_overlap, amp=True,
                                       refiners=refiners)
        callbacks.progress("encoding", .63, "Preparing your stems")
        with ThreadPoolExecutor(max_workers=min(8, len(sources))) as pool:
            futures = [pool.submit(sf.write, folder / f"{kind}.flac", values.T, sr, subtype="PCM_24", format="FLAC")
                       for kind, values in sources.items()]
            timed("encodeFlac", lambda: [future.result() for future in futures])
        handoff = {"payload": payload, "sampleRate": int(sr), "mixGain": float(gain), "stems": list(sources),
                   "startedAt": started_at, "timings": timed.timings}
        (folder / HANDOFF).write_text(json.dumps(handoff))
        return handoff
    except Exception as error:
        _fail(callbacks, payload, error)


def finish_web_job(folder, beat_model):
    """CPU half: streams, peaks, analysis, uploads and the done callback.

    Reads the FLAC stems ``separate_web_job`` wrote. The stems carry the common
    gain, so the unscaled mix is their sum divided by ``mixGain``.
    """
    from cloud.analysis import analyse
    from cloud.engine import peaks
    import numpy as np
    import soundfile as sf

    folder = Path(folder)
    handoff = json.loads((folder / HANDOFF).read_text())
    payload, sr, gain = handoff["payload"], handoff["sampleRate"], handoff["mixGain"]
    callbacks = Callbacks(payload["callbackUrl"], os.environ["CALLBACK_SECRET"])
    timed = _Timer(payload["separationId"], handoff["timings"])
    elapsed = lambda: time.time() - handoff["startedAt"]
    try:
        client = r2_client()
        transfer = transfer_config()
        bucket, prefix = os.environ["R2_BUCKET"], payload["outputPrefix"]
        sources = {kind: np.ascontiguousarray(sf.read(folder / f"{kind}.flac", dtype="float32", always_2d=True)[0].T)
                   for kind in handoff["stems"]}
        mix = sum(sources.values()) / gain

        def upload(path, key, mime):
            client.upload_file(str(path), bucket, prefix + "/" + key,
                               ExtraArgs={"ContentType": mime}, Config=transfer)

        def write_json(name, value):
            path = folder / name
            path.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False))
            upload(path, name, "application/json")

        with ThreadPoolExecutor(max_workers=min(8, len(sources)) + 1) as pool:
            def parallel(function):
                futures = [pool.submit(function, kind, values) for kind, values in sources.items()]
                for future in futures:
                    future.result()

            analysis_future = pool.submit(timed, "analyse", analyse, mix, sources, sr, beat_model=beat_model)
            timed("encodeStream", parallel, lambda kind, values: encode_stream(folder / f"{kind}.webm", values, sr))
            peak_data = {"version": 1, "buckets": 2000, "durationSec": mix.shape[-1] / sr,
                         "stems": {kind: peaks(values) for kind, values in sources.items()}}

            def upload_streams():
                parallel(lambda kind, values: upload(folder / f"{kind}.webm", f"stream/{kind}.webm", "audio/webm"))
                write_json("peaks.json", peak_data)

            timed("uploadStream", upload_streams)
            callbacks.progress("analysing", .85, "Finding beats, chords and sections")
            analysis = analysis_future.result()
            timed("uploadStream", write_json, "analysis.json", analysis)
            result = result_manifest(sources, sr, mix, gain, elapsed(), timed.timings)
            # Playback-ready marker: all streams and metadata exist before done.
            write_json("result.json", result)
            LOG.info("Web job %s playback ready %s total %.3fs", payload["separationId"], result["timings"], elapsed())
            # Deliver immediately. Retry backoff overlaps the FLAC uploads.
            done_future = pool.submit(callbacks.send, {"type": "done", "result": result, "analysis": analysis})
            try:
                timed("uploadFlac", parallel, lambda kind, values: upload(folder / f"{kind}.flac", f"flac/{kind}.flac", "audio/flac"))
                result = {**result, "timings": {key: round(value, 3) for key, value in timed.timings.items()}}
                write_json("result.json", result)
                LOG.info("Web job %s downloads ready %s total %.3fs", payload["separationId"], result["timings"], elapsed())
            except Exception:
                # A post-done download failure must never turn a playable song
                # into a failed separation or send a contradictory refund event.
                LOG.exception("Web job %s FLAC export failed after playback was ready", payload["separationId"])
            try:
                done_future.result()
            except Exception:
                LOG.warning("Web job %s done callback unavailable; result remains in R2", payload["separationId"])
    except Exception as error:
        _fail(callbacks, payload, error)
    return result


def run_web_job(payload, folder, separator, beat_model, *, batch_size=4, num_overlap=2, refiners=None):
    """Both halves in one container (tests, and TIMBREL_WEB_SPLIT=0)."""
    separate_web_job(payload, folder, separator, batch_size=batch_size, num_overlap=num_overlap, refiners=refiners)
    return finish_web_job(folder, beat_model)
