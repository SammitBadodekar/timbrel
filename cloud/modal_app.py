"""Deploy: modal deploy cloud/modal_app.py (private, scale-to-zero L4 service)."""
import json
import os
import tempfile
import shutil
import time
from pathlib import Path

import modal
from cloud.download import download_models

from cloud.contracts import (
    CATALOG, GPU_TIMEOUT_SEC, MAX_AUDIO_BYTES, MAX_DURATION_SEC, MAX_STEMS,
    MODEL_VERSION, job_key, valid_job_id, validate_stems,
)

# Web capacity is independent of the desktop's single-use L4 function.
# Ordered fallback list: Modal tries each type in turn instead of queueing for
# one. Benchmarked 2026-12-05 (5:18 song, 5 stems, cloud/bench_gpu.py): separation
# took A100 10.4 s, L40S 17.8 s, A10 27.4 s, L4 49.3 s, T4 60.4 s. Faster cards
# bill fewer seconds, so A100-40GB is also the cheapest per job (~$0.016 incl.
# fixed overhead, vs ~$0.014 A10 but 2.6x slower). H100 and RTX-PRO-6000 are
# faster still but over the per-song cost budget; T4 is too slow to keep.
# Each type gets its own GPU snapshot (first start on a type is slower).
WEB_GPUS = [g.strip() for g in os.getenv(
    "TIMBREL_WEB_GPU", "A100-40GB,A100-80GB,L40S,A10,L4").split(",") if g.strip()]
WEB_MIN_CONTAINERS = int(os.getenv("TIMBREL_WEB_MIN_CONTAINERS", "0"))
# Split jobs use up to WEB_FANOUT containers per song, so allow headroom.
WEB_MAX_CONTAINERS = int(os.getenv("TIMBREL_WEB_MAX_CONTAINERS", "12"))
# Cost first: release the GPU 2 s after a job instead of idling (billed) for
# minutes. Raise it only when a warm worker is worth paying for.
WEB_SCALEDOWN_WINDOW = int(os.getenv("TIMBREL_WEB_SCALEDOWN_WINDOW", "2"))
# "auto" picks from the card's memory (see batch_size_for); a number pins it.
WEB_BATCH_SIZE = os.getenv("TIMBREL_WEB_BATCH_SIZE", "auto")
WEB_NUM_OVERLAP = int(os.getenv("TIMBREL_WEB_NUM_OVERLAP", "2"))
# 1: the GPU job ends at playable stems (streams, peaks, beat grid, done);
# a CPU container then adds chords/key/sections and uploads the FLACs.
# 0: both halves in the GPU container.
WEB_SPLIT = os.getenv("TIMBREL_WEB_SPLIT", "1") == "1"
# Split one song across up to WEB_FANOUT GPU containers, each segment at least
# WEB_SEGMENT_SEC long (1 = never split).
WEB_FANOUT = int(os.getenv("TIMBREL_WEB_FANOUT", "1"))
WEB_SEGMENT_SEC = float(os.getenv("TIMBREL_WEB_SEGMENT_SEC", "75"))

ROOT = Path(__file__).resolve().parents[1]
# TIMBREL_APP_NAME deploys a side-by-side copy (e.g. to benchmark one GPU type).
app = modal.App(os.getenv("TIMBREL_APP_NAME", "timbrel-separation"))
results = modal.Volume.from_name("timbrel-separation-results", create_if_missing=True)
jobs = modal.Dict.from_name("timbrel-separation-jobs", create_if_missing=True)
# GPU -> CPU handoff of a web job's FLAC stems; each job folder is deleted by
# the finisher (or by the GPU worker when separation itself fails).
web_work = modal.Volume.from_name("timbrel-web-work", create_if_missing=True)
WORK_ROOT = Path("/work")
RESULT_ROOT = Path("/results")
RETENTION_SEC = 24 * 60 * 60


gpu_base = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libsndfile1")
    .pip_install_from_requirements(ROOT / "cloud/requirements.txt")
    .run_function(download_models)
)


def with_sources(image):
    # Local files must be the last build step (Modal mounts them at startup).
    return (
        image.add_local_python_source("cloud")
        .add_local_file(ROOT / "packages/core/src/stem-catalog.json", "/root/cloud/stem-catalog.json")
        .add_local_dir(ROOT / "sidecar/timbrel_sidecar", "/root/timbrel_sidecar", ignore=["__pycache__/**"])
    )


gpu_image = with_sources(gpu_base)
web_gpu_image = with_sources(gpu_base.env({"TIMBREL_WEB_BATCH_SIZE": WEB_BATCH_SIZE, "TIMBREL_WEB_NUM_OVERLAP": str(WEB_NUM_OVERLAP),
                                           "TIMBREL_WEB_SPLIT": "1" if WEB_SPLIT else "0", "TIMBREL_WEB_FANOUT": str(WEB_FANOUT),
                                           "TIMBREL_WEB_SEGMENT_SEC": str(WEB_SEGMENT_SEC)}))
api_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("fastapi==0.141.1")
    .add_local_python_source("cloud")
    .add_local_file(ROOT / "packages/core/src/stem-catalog.json", "/root/cloud/stem-catalog.json")
)


@app.function(
    image=gpu_image, gpu="L4", cpu=(1.0, 2.0), memory=(4096, 16384),
    volumes={"/results": results}, max_containers=1, min_containers=0,
    buffer_containers=0, scaledown_window=2, single_use_containers=True,
    timeout=GPU_TIMEOUT_SEC, startup_timeout=180, retries=0,
)
def separate(audio: bytes, stems: list[str], key: str):
    from cloud.engine import run

    def report(stage, progress, message):
        jobs[("progress", key)] = {"status": "running", "stage": stage, "progress": progress, "message": message}

    try:
        result = run(audio, stems, RESULT_ROOT / key, report)
        results.commit()
        return result
    except Exception:
        jobs[("progress", key)] = {"status": "error", "message": "Separation failed. See the Modal job logs before retrying."}
        raise


@app.function(
    image=api_image, volumes={"/results": results}, cpu=(0.125, 1.0),
    memory=(256, 1024), max_containers=1, min_containers=0, buffer_containers=0,
    scaledown_window=2, timeout=150,
)
@modal.concurrent(max_inputs=1)
@modal.asgi_app(requires_proxy_auth=True)
def api():
    from fastapi import FastAPI, HTTPException, Request
    from fastapi.responses import FileResponse, JSONResponse

    web = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    def checked_key(key):
        if not valid_job_id(key):
            raise HTTPException(404, "Unknown job.")
        return key

    def cached_manifest(key):
        path = RESULT_ROOT / key / "result.json"
        if not path.is_file():
            return None
        return json.loads(path.read_text())

    @web.get("/health")
    def health():
        return {"version": 1, "model": MODEL_VERSION, "gpu": "L4", "maxStems": MAX_STEMS, "maxDurationSec": MAX_DURATION_SEC, "maxAudioBytes": MAX_AUDIO_BYTES, "gpuTimeoutSec": GPU_TIMEOUT_SEC}

    @web.post("/jobs")
    async def submit(request: Request, stems: str, retry: bool = False):
        try:
            selected = validate_stems(json.loads(stems))
        except (ValueError, TypeError):
            raise HTTPException(400, "Invalid instrument selection.")
        chunks = bytearray()
        async for chunk in request.stream():
            chunks.extend(chunk)
            if len(chunks) > MAX_AUDIO_BYTES:
                raise HTTPException(413, "Audio must be smaller than 100 MB.")
        if not chunks:
            raise HTTPException(400, "Audio is empty.")
        audio = bytes(chunks)
        key = job_key(audio, selected)
        await results.reload.aio()
        cached = cached_manifest(key)
        if cached:
            return {"jobId": key, "cached": True}
        existing = await jobs.get.aio(("call", key), None)
        if existing:
            call = modal.FunctionCall.from_id(existing)
            try:
                await call.get.aio(timeout=0)
                if not retry:
                    raise HTTPException(409, "The downloadable files expired. Retry explicitly to recreate them.")
            except TimeoutError:
                return {"jobId": key, "cached": False}
            except HTTPException:
                raise
            except Exception:
                if not retry:
                    raise HTTPException(409, "The previous job failed or expired. Retry explicitly to start a new job.")

        # No scheduled cleanup container: expire old downloadable files when
        # another upload arrives. Modal function inputs/logs follow its retention.
        cutoff = time.time() - RETENTION_SEC
        for folder in RESULT_ROOT.iterdir():
            if folder.is_dir() and valid_job_id(folder.name) and folder.stat().st_mtime < cutoff:
                shutil.rmtree(folder)
        await results.commit.aio()

        # Atomic reservation also prevents duplicate charges across a rolling
        # deployment. A interrupted submission fails closed instead of respawning.
        lock = ("submitting", key)
        if not await jobs.put.aio(lock, True, skip_if_exists=True):
            raise HTTPException(409, "This upload is already being submitted. Try reconnecting in a moment.")
        try:
            await jobs.put.aio(("progress", key), {"status": "running", "stage": "loading-model", "progress": 0, "message": "Waiting for a Modal GPU"})
            call = await separate.spawn.aio(audio, selected, key)
            await jobs.put.aio(("call", key), call.object_id)
        except Exception:
            # Keep the reservation if submission's outcome is unknown. A
            # timeout must not silently launch a second paid GPU invocation.
            raise HTTPException(503, "Submission could not be confirmed. Check Modal before retrying.")
        await jobs.pop.aio(lock, None)
        return {"jobId": key, "cached": False}

    @web.get("/jobs/{key}")
    async def status(key: str):
        checked_key(key)
        # Downloadable artifacts can outlive Modal's FunctionCall result. Serve
        # the committed manifest first so reconnecting still works in that case.
        await results.reload.aio()
        cached = cached_manifest(key)
        if cached:
            return {"status": "done", "result": cached}
        call_id = await jobs.get.aio(("call", key), None)
        if not call_id:
            raise HTTPException(404, "Job is no longer available.")
        try:
            result = await modal.FunctionCall.from_id(call_id).get.aio(timeout=0)
        except TimeoutError:
            progress = await jobs.get.aio(("progress", key), {"status": "running", "stage": "loading-model", "progress": 0})
            return JSONResponse(progress, status_code=202)
        except Exception:
            return {"status": "error", "message": "Modal separation failed or timed out. No automatic retry was started. Check the job logs and workspace budget."}
        await results.reload.aio()
        if not cached_manifest(key):
            return {"status": "error", "message": "Downloadable files expired. Separate this selection again to recreate them."}
        return {"status": "done", "result": result}

    @web.get("/jobs/{key}/files/{filename}")
    async def download(key: str, filename: str):
        checked_key(key)
        allowed = {"peaks.json"} | {f"{kind}.flac" for kind in CATALOG}
        if filename not in allowed:
            raise HTTPException(404, "Unknown result file.")
        await results.reload.aio()
        folder = RESULT_ROOT / key
        if not (folder / "result.json").exists():
            raise HTTPException(404, "Result is not ready or has expired.")
        path = folder / filename if filename == "peaks.json" else folder / "stems" / filename
        if not path.is_file():
            raise HTTPException(404, "Result file not found.")
        return FileResponse(path, media_type="application/json" if filename.endswith(".json") else "audio/flac", filename=filename)

    return web


@app.cls(
    image=web_gpu_image, gpu=WEB_GPUS if len(WEB_GPUS) > 1 else WEB_GPUS[0], cpu=(8.0, 8.0), memory=(8192, 32768),
    min_containers=WEB_MIN_CONTAINERS, max_containers=WEB_MAX_CONTAINERS,
    buffer_containers=0, scaledown_window=WEB_SCALEDOWN_WINDOW,
    enable_memory_snapshot=True, experimental_options={"enable_gpu_snapshot": True},
    secrets=[modal.Secret.from_name("timbrel-r2"), modal.Secret.from_name("timbrel-callback")],
    volumes={"/work": web_work},
    timeout=GPU_TIMEOUT_SEC, startup_timeout=300, retries=0,
)
class WebSeparator:
    @modal.enter(snap=True)
    def load(self):
        import logging
        import numpy as np
        import torch
        from msst import Separator
        from cloud.analysis import load_beat_model

        logging.basicConfig(level=logging.INFO)
        torch.set_num_threads(2)
        self.separator = Separator(model_type="bs_roformer", config_path="/models/mega53.yaml", checkpoint_path="/models/mega53.ckpt", detailed_progress=False)
        self.separator.__enter__()
        if not self.separator.device.startswith("cuda"):
            raise RuntimeError("The web worker requires CUDA.")
        # Second-stage models stay resident so refined stems add no load time.
        from cloud.refiners import REFINERS, load_refiner
        self.refiners = {name: load_refiner(name) for name in REFINERS}
        # The beat grid comes from the original mix on the GPU, while separation runs.
        try:
            self.beat_model = load_beat_model()
        except Exception:
            logging.exception("Beat This unavailable; web analysis will use librosa")
            self.beat_model = False
        # Tiny one-head pass warms CUDA kernels without evaluating all 53 heads.
        with torch.inference_mode(), torch.autocast("cuda", dtype=torch.float16):
            self.separator._model(torch.zeros((1, 2, 44100), device=self.separator.device), active_stem_ids=[0])
        if self.beat_model is not False:
            self.beat_model(np.zeros(22050, dtype=np.float32), 22050)
        torch.cuda.synchronize()
        from cloud.engine import batch_size_for
        props = torch.cuda.get_device_properties(0)
        self.gpu_name = props.name
        self.batch_size = batch_size_for(props.total_memory, WEB_BATCH_SIZE)
        logging.info("Web worker on %s (%.0f GB), batch size %d", props.name, props.total_memory / 2**30, self.batch_size)
        if not WEB_SPLIT:
            _warm_analysis()

    @modal.exit()
    def close(self):
        self.separator.__exit__(None, None, None)
        for refiner in self.refiners.values():
            refiner.close()

    def _options(self):
        return dict(batch_size=self.batch_size, num_overlap=WEB_NUM_OVERLAP, refiners=self.refiners)

    @modal.method()
    def segment(self, mix_bytes: bytes, channels: int, sr: int, stems: list):
        """One padded segment of a split job (see web_job.separate_segment)."""
        from cloud.web_job import separate_segment

        return separate_segment(mix_bytes, channels, sr, stems, self.separator, **self._options())

    @modal.method()
    def run(self, payload: dict):
        from cloud.web_job import publish_web_job, run_web_job, segment_parts, validate_web_job

        import logging
        import torch

        options = self._options()
        torch.cuda.reset_peak_memory_stats()
        if not WEB_SPLIT:
            with tempfile.TemporaryDirectory(prefix="timbrel-web-") as folder:
                return run_web_job(payload, folder, self.separator, self.beat_model, **options)
        separation_id = validate_web_job(payload)["separationId"]
        folder = WORK_ROOT / separation_id
        remote = lambda mix_bytes, channels, sr, stems: WebSeparator().segment.remote(mix_bytes, channels, sr, stems)
        job = dict(parts=lambda seconds: segment_parts(seconds, WEB_FANOUT, WEB_SEGMENT_SEC),
                   segment_runner=remote if WEB_FANOUT > 1 else None, worker={"gpu": self.gpu_name})
        try:
            try:
                publish_web_job(payload, folder, self.separator, self.beat_model, **options, **job)
            except torch.cuda.OutOfMemoryError:
                # A smaller card than the batch size assumed (or an unusually
                # long song): retry once at batch 1 rather than failing the job.
                if options["batch_size"] == 1:
                    raise
                logging.warning("CUDA OOM on %s at batch %d; retrying at batch 1", self.gpu_name, options["batch_size"])
                torch.cuda.empty_cache()
                shutil.rmtree(folder, ignore_errors=True)
                publish_web_job(payload, folder, self.separator, self.beat_model, **{**options, "batch_size": 1}, **job)
            logging.info("Web job %s on %s, peak VRAM %.1f GB", separation_id, self.gpu_name, torch.cuda.max_memory_allocated() / 2**30)
            web_work.commit()
        except Exception:
            shutil.rmtree(folder, ignore_errors=True)
            web_work.commit()
            raise
        # Stems are already playable; chords/key/sections and FLAC uploads follow on a CPU container.
        WebFinisher().finish.spawn(separation_id)
        return {"handoff": separation_id}


def _warm_analysis():
    """Compile librosa's lazy CPU/JIT paths into the memory snapshot."""
    import numpy as np
    from cloud.analysis import analyse

    fixture = (.01 * np.sin(2 * np.pi * 440 * np.arange(22050 * 2) / 22050)).astype(np.float32)
    analyse(fixture, {"piano": fixture}, 22050, beat_model=lambda y, sr: (np.array([0, .5, 1, 1.5]), np.array([0])))


@app.cls(
    image=web_gpu_image, cpu=(2.0, 4.0), memory=(4096, 12288),
    min_containers=0, max_containers=WEB_MAX_CONTAINERS * 2, buffer_containers=0, scaledown_window=2,
    enable_memory_snapshot=True,
    secrets=[modal.Secret.from_name("timbrel-r2"), modal.Secret.from_name("timbrel-callback")],
    volumes={"/work": web_work},
    timeout=GPU_TIMEOUT_SEC, startup_timeout=300, retries=0,
)
class WebFinisher:
    """CPU follow-up of a web job: chords, key, sections, FLAC uploads, analysis callback."""

    @modal.enter(snap=True)
    def load(self):
        import logging
        import torch
        from cloud.analysis import load_beat_model

        logging.basicConfig(level=logging.INFO)
        torch.set_num_threads(4)
        try:
            self.beat_model = load_beat_model()  # CPU here; Beat This supports it.
        except Exception:
            logging.exception("Beat This unavailable; web analysis will use librosa")
            self.beat_model = False
        _warm_analysis()

    @modal.method()
    def finish(self, separation_id: str):
        from cloud.web_job import finish_analysis_job

        if not separation_id or "/" in separation_id or separation_id in (".", ".."):
            raise ValueError("Invalid separation id.")
        folder = WORK_ROOT / separation_id
        web_work.reload()
        try:
            return finish_analysis_job(folder, self.beat_model)
        finally:
            shutil.rmtree(folder, ignore_errors=True)
            web_work.commit()


@app.function(
    image=api_image, cpu=(0.125, 1.0), memory=(256, 1024),
    max_containers=2, min_containers=0, scaledown_window=120, timeout=150,
)
@modal.concurrent(max_inputs=32)
@modal.asgi_app(requires_proxy_auth=True)
def web_api():
    from fastapi import FastAPI, HTTPException, Request
    from cloud.web_job import validate_web_job

    web = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @web.post("/web/jobs")
    async def submit(request: Request):
        try:
            payload = validate_web_job(await request.json())
        except (ValueError, TypeError):
            raise HTTPException(400, "Invalid job details or instrument selection.")
        try:
            call = await WebSeparator().run.spawn.aio(payload)
        except Exception:
            raise HTTPException(503, "We couldn't confirm submission. Please check the song status before retrying.")
        return {"callId": call.object_id}

    @web.post("/web/jobs/{call_id}/cancel")
    async def cancel(call_id: str):
        # Used by the API to move a job that is still waiting for a GPU to
        # another workspace. Cancelling a finished call is a harmless no-op.
        try:
            await modal.FunctionCall.from_id(call_id).cancel.aio()
        except Exception:
            raise HTTPException(503, "Could not cancel the job.")
        return {"cancelled": True}

    @web.get("/web/jobs/{call_id}")
    async def status(call_id: str):
        try:
            await modal.FunctionCall.from_id(call_id).get.aio(timeout=0)
        except TimeoutError:
            return {"status": "running"}
        except Exception:
            return {"status": "error"}
        return {"status": "done"}

    return web
