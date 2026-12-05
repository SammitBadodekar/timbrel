"""GPU-type benchmark for the web separation step (ephemeral; never deployed).

Separate app "timbrel-bench" built from the production GPU image. It measures,
per GPU type: model load (enter; no snapshot, since ephemeral apps cannot
snapshot), decode, full-song separation (5 and 6 Mega 53 heads, FP16 autocast,
overlap 2), an 80 s segment, a batch-size sweep, optional torch.compile, and
Beat This GPU inference.

Run from the repository root (audio is uploaded to the "timbrel-bench" Volume):

    MODAL_PROFILE=sammitbadodekar1 modal run -m cloud.bench_gpu::main \
        --gpus T4,L4,A10,L40S,A100-40GB,A100-80GB,H100,RTX-PRO-6000 \
        --compile-gpus L4,L40S,H100 --out /tmp/timbrel-bench.json

torch.compile accuracy and warm-cache (Mega-Cache on the Volume) start-up:

    MODAL_PROFILE=sammitbadodekar1 modal run -m cloud.bench_gpu::compile_cache_main \
        --gpus L4,L40S --out /tmp/timbrel-compile.json
"""
import json
import os
import threading
import time
import traceback
from pathlib import Path

import modal

# Image definitions only; importing creates lazy references, nothing is deployed.
from cloud.modal_app import gpu_base, with_sources

app = modal.App("timbrel-bench")
bench_volume = modal.Volume.from_name("timbrel-bench", create_if_missing=True)
image = with_sources(gpu_base)
AUDIO_ROOT = Path("/bench")
STEMS5 = ["vocals", "drums", "bass", "guitar", "piano"]
STEMS6 = ["vocals", "drums", "bass", "acoustic-guitar", "electric-guitar", "piano"]
MODULE_T = time.time()


def _noop(*_):
    pass


@app.cls(
    image=image, gpu="L4", cpu=(4.0, 8.0), memory=(8192, 32768),
    volumes={"/bench": bench_volume}, min_containers=0, max_containers=1,
    buffer_containers=0, scaledown_window=2, timeout=3600, startup_timeout=600,
    # Memory/GPU snapshots are disabled for ephemeral (`modal run`) apps, so
    # enter() here is the full no-snapshot model load.
)
class Bench:
    @modal.enter()
    def load(self):
        t = {"module_to_enter": time.time() - MODULE_T}
        start = time.perf_counter()
        import torch
        from msst import Separator
        t["import_torch_msst"] = time.perf_counter() - start
        torch.set_num_threads(2)
        mark = time.perf_counter()
        self.separator = Separator(model_type="bs_roformer", config_path="/models/mega53.yaml", checkpoint_path="/models/mega53.ckpt", detailed_progress=False)
        self.separator.__enter__()
        t["load_mega53"] = time.perf_counter() - mark
        mark = time.perf_counter()
        with torch.inference_mode(), torch.autocast("cuda", dtype=torch.float16):
            self.separator._model(torch.zeros((1, 2, 44100), device=self.separator.device), active_stem_ids=[0])
        torch.cuda.synchronize()
        t["warm_forward"] = time.perf_counter() - mark
        t["enter_total"] = time.perf_counter() - start
        self.enter_times = t
        self.loaded_at = time.time()

        self.ready_at = time.time()
        print("enter", json.dumps(t), flush=True)

    def _info(self):
        import torch
        props = torch.cuda.get_device_properties(0)
        return {"gpu": props.name, "vram_gb": props.total_memory / 2**30, "enter": self.enter_times}

    @modal.method()
    def ping(self):
        return {**self._info(), "since_ready_s": time.time() - self.ready_at}

    def _sep(self, mix, sr, stems, batch_size, num_overlap=2):
        import torch
        from cloud.engine import separate_decoded
        torch.cuda.synchronize()
        torch.cuda.reset_peak_memory_stats()
        start = time.perf_counter()
        separate_decoded(mix, sr, stems, _noop, separator=self.separator, batch_size=batch_size, num_overlap=num_overlap, amp=True, refiners={})
        torch.cuda.synchronize()
        result = {"s": round(time.perf_counter() - start, 2), "stems": len(stems), "len_s": round(mix.shape[-1] / sr),
                  "batch": batch_size, "overlap": num_overlap,
                  "peak_alloc_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2),
                  "peak_reserved_gb": round(torch.cuda.max_memory_reserved() / 2**30, 2)}
        print("sep", json.dumps(result), flush=True)
        return result

    def _try(self, fn, *args, **kwargs):
        import torch
        try:
            return fn(*args, **kwargs)
        except torch.cuda.OutOfMemoryError:
            torch.cuda.empty_cache()
            return {"error": "oom", "batch": kwargs.get("batch_size", args[3] if len(args) > 3 else None)}
        except Exception as error:  # Keep the rest of the run going.
            return {"error": f"{type(error).__name__}: {error}"[:500]}

    @modal.method()
    def bench(self, song: str, long_song: str = "", sweep: list[int] = (), beat: bool = True, segment_start: float = 60.0, segment_len: float = 80.0):
        import torch
        from cloud.engine import batch_size_for, decode_file

        began = time.perf_counter()
        out = self._info()
        start = time.perf_counter()
        mix, sr = decode_file(AUDIO_ROOT / song, _noop)
        out["decode_s"] = round(time.perf_counter() - start, 2)
        out["duration_s"] = mix.shape[-1] / sr
        auto = batch_size_for(torch.cuda.get_device_properties(0).total_memory)
        out["auto_batch"] = auto
        out["full5"] = [self._try(self._sep, mix, sr, STEMS5, auto) for _ in range(2)]
        out["full6"] = [self._try(self._sep, mix, sr, STEMS6, auto) for _ in range(2)]
        out["full5_overlap1"] = self._try(self._sep, mix, sr, STEMS5, auto, 1)
        segment = mix[:, int(segment_start * sr):int((segment_start + segment_len) * sr)].copy()
        out["seg80_5"] = [self._try(self._sep, segment, sr, STEMS5, auto) for _ in range(2)]
        out["seg80_6"] = self._try(self._sep, segment, sr, STEMS6, auto)
        out["sweep5"] = []
        for size in sweep:
            if size == auto:
                continue
            result = self._try(self._sep, mix, sr, STEMS5, size)
            out["sweep5"].append(result)
            if result.get("error") == "oom":
                break
        if long_song:
            start = time.perf_counter()
            long_mix, long_sr = decode_file(AUDIO_ROOT / long_song, _noop)
            out["long_decode_s"] = round(time.perf_counter() - start, 2)
            out["long_duration_s"] = long_mix.shape[-1] / long_sr
            out["long5"] = self._try(self._sep, long_mix, long_sr, STEMS5, auto)
            del long_mix
        if beat:
            out["beat"] = self._try(self._beat, mix, sr)
        out["bench_total_s"] = round(time.perf_counter() - began, 1)
        return out

    def _beat(self, mix, sr):
        import torch
        from cloud.analysis import load_beat_model
        start = time.perf_counter()
        model = load_beat_model()
        result = {"load_s": round(time.perf_counter() - start, 2), "device": str(getattr(model, "device", "?"))}
        y = mix.mean(axis=0)
        runs = []
        for _ in range(2):
            torch.cuda.synchronize()
            start = time.perf_counter()
            beats, downbeats = model(y, sr)
            torch.cuda.synchronize()
            runs.append(round(time.perf_counter() - start, 2))
        result.update(runs=runs, beats=len(beats), downbeats=len(downbeats))
        del model
        torch.cuda.empty_cache()
        return result

    @modal.method()
    def bench_compile(self, song: str, modes: list[str], batch_size: int = 0, segment_len: float = 80.0):
        """torch.compile the shared BS-RoFormer forward (FP16 autocast kept)."""
        import torch
        from cloud.engine import batch_size_for, decode_file

        mix, sr = decode_file(AUDIO_ROOT / song, _noop)
        size = batch_size or batch_size_for(torch.cuda.get_device_properties(0).total_memory)
        segment = mix[:, :int(segment_len * sr)].copy()
        base = self.separator._model
        out = {"gpu": torch.cuda.get_device_properties(0).name, "batch": size,
               "eager_full5": self._try(self._sep, mix, sr, STEMS5, size)}
        for mode in modes:
            torch._dynamo.reset()
            entry = {}
            try:
                self.separator._model = torch.compile(base, mode=None if mode == "default" else mode, dynamic=False)
                # First call compiles (full and tail batch shapes); time it separately.
                start = time.perf_counter()
                entry["first_segment_incl_compile"] = self._sep(segment, sr, STEMS5, size)
                entry["compile_wall_s"] = round(time.perf_counter() - start, 1)
                entry["full5"] = [self._sep(mix, sr, STEMS5, size) for _ in range(2)]
            except Exception as error:
                entry["error"] = f"{type(error).__name__}: {error}"[:800]
                entry["trace"] = traceback.format_exc()[-1500:]
            finally:
                self.separator._model = base
                torch.cuda.empty_cache()
            out[mode] = entry
        return out

    @modal.method()
    def compile_cache(self, song: str, phase: str, mode: str = "default", segment_len: float = 80.0):
        """phase "save": compile cold, check accuracy vs eager, save the Mega-Cache
        to the bench Volume. phase "load": in a fresh container, load it first and
        time how long compilation takes with a warm cache."""
        import numpy as np
        import torch
        from cloud.engine import batch_size_for, decode_file, separate_decoded

        props = torch.cuda.get_device_properties(0)
        cache = AUDIO_ROOT / f"megacache-{props.name.replace(' ', '_')}-{mode}.bin"
        mix, sr = decode_file(AUDIO_ROOT / song, _noop)
        size = batch_size_for(props.total_memory)
        segment = mix[:, int(60 * sr):int((60 + segment_len) * sr)].copy()
        base = self.separator._model
        out = {"gpu": props.name, "phase": phase, "batch": size}

        def run(audio):
            torch.cuda.synchronize()
            start = time.perf_counter()
            sources = separate_decoded(audio, sr, STEMS5, _noop, separator=self.separator, batch_size=size, num_overlap=2, amp=True, refiners={})[0]
            torch.cuda.synchronize()
            return sources, round(time.perf_counter() - start, 2)

        eager, out["eager_segment_s"] = run(segment)
        if phase == "load":
            bench_volume.reload()
            start = time.perf_counter()
            torch.compiler.load_cache_artifacts(cache.read_bytes())
            out["load_cache_s"] = round(time.perf_counter() - start, 2)
        self.separator._model = torch.compile(base, mode=None if mode == "default" else mode, dynamic=False)
        try:
            compiled, out["first_segment_incl_compile_s"] = run(segment)
            _, out["second_segment_s"] = run(segment)
            out["full5_s"] = [run(mix)[1] for _ in range(2)]
            # Accuracy of compiled vs eager FP16 output, per stem (higher is closer).
            out["snr_db_vs_eager"] = {k: round(float(10 * np.log10(np.sum(eager[k] ** 2) / max(np.sum((eager[k] - compiled[k]) ** 2), 1e-20))), 1) for k in eager}
            out["max_abs_diff"] = round(max(float(np.max(np.abs(eager[k] - compiled[k]))) for k in eager), 5)
            if phase == "save":
                artifacts = torch.compiler.save_cache_artifacts()
                if artifacts:
                    cache.write_bytes(artifacts[0])
                    bench_volume.commit()
                    out["cache_mb"] = round(len(artifacts[0]) / 2**20, 1)
        except Exception as error:
            out["error"] = f"{type(error).__name__}: {error}"[:800]
            out["trace"] = traceback.format_exc()[-1500:]
        finally:
            self.separator._model = base
        return out


@app.local_entrypoint()
def compile_cache_main(gpus: str = "L4,L40S", song: str = "weirdfishes.flac", mode: str = "default", out: str = ""):
    """modal run -m cloud.bench_gpu::compile_cache_main (song already on the Volume)."""
    results, lock = {}, threading.Lock()

    def one(gpu):
        record = {}
        try:
            record["save"] = Bench.with_options(gpu=gpu)().compile_cache.remote(song, "save", mode)
            print(json.dumps({gpu: record}), flush=True)
            time.sleep(20)  # first container scales down; the next call starts a fresh process
            record["load"] = Bench.with_options(gpu=gpu)().compile_cache.remote(song, "load", mode)
        except Exception as error:
            record["error"] = f"{type(error).__name__}: {error}"[:800]
        with lock:
            results[gpu] = record
            print(json.dumps({gpu: record}, default=str), flush=True)

    threads = [threading.Thread(target=one, args=(gpu.strip(),)) for gpu in gpus.split(",") if gpu.strip()]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    if out:
        Path(out).write_text(json.dumps(results, indent=1, default=str))


@app.local_entrypoint()
def main(gpus: str = "T4,L4,A10,L40S,A100-40GB,A100-80GB,H100,RTX-PRO-6000",
         song: str = "weirdfishes.flac", long_song: str = "lih.flac",
         songs_dir: str = "videos/shorts/songs", sweep: str = "1,2,4,8",
         compile_gpus: str = "L4,L40S", compile_modes: str = "default,reduce-overhead",
         restore_check: bool = False, out: str = ""):
    names = [song] + ([long_song] if long_song else [])
    with bench_volume.batch_upload(force=True) as batch:
        for name in names:
            batch.put_file(os.path.join(songs_dir, name), f"/{name}")
    sizes = [int(x) for x in sweep.split(",") if x.strip()]
    results, lock = {}, threading.Lock()

    def one(gpu):
        record = {"gpu_type": gpu}
        bench = Bench.with_options(gpu=gpu)()
        try:
            start = time.time()
            record["cold_ping"] = bench.ping.remote()
            record["cold_ping_wall_s"] = round(time.time() - start, 1)
            start = time.time()
            record["bench"] = bench.bench.remote(song, long_song, sizes)
            record["bench_wall_s"] = round(time.time() - start, 1)
            if gpu in compile_gpus.split(","):
                start = time.time()
                record["compile"] = bench.bench_compile.remote(song, compile_modes.split(","))
                record["compile_wall_s"] = round(time.time() - start, 1)
            if restore_check:
                time.sleep(20)  # let the container scale down, then measure a second cold start
                start = time.time()
                record["restore_ping"] = bench.ping.remote()
                record["restore_ping_wall_s"] = round(time.time() - start, 1)
        except Exception as error:
            record["error"] = f"{type(error).__name__}: {error}"[:800]
        with lock:
            results[gpu] = record
            print(json.dumps(record, default=str), flush=True)

    threads = [threading.Thread(target=one, args=(gpu.strip(),)) for gpu in gpus.split(",") if gpu.strip()]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    if out:
        Path(out).write_text(json.dumps(results, indent=1, default=str))
        print("wrote", out)
