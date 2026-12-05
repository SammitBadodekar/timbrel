"""End-to-end check of one deployed workspace without proxy tokens.

Calls WebSeparator.run through the Modal SDK (MODAL_PROFILE picks the
workspace), receives the signed callbacks on a local server behind a
cloudflared quick tunnel, then lists and deletes the R2 outputs.

  infisical run --env prod --path /timbrel -- \
    MODAL_PROFILE=<profile> uv run --with modal --with boto3 \
    python cloud/pool_smoke.py <audio file> [stem ...]
"""
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import boto3
import modal

audio, stems = sys.argv[1], sys.argv[2:] or ["vocals", "drums", "bass"]
secret = os.environ["CALLBACK_SECRET"].encode()
events, done, analysed = [], threading.Event(), threading.Event()
t0 = time.time()


class Hook(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        stamp = self.headers.get("X-Timbrel-Timestamp", "")
        want = "sha256=" + hmac.new(secret, stamp.encode() + b"." + body, hashlib.sha256).hexdigest()
        ok = hmac.compare_digest(want, self.headers.get("X-Timbrel-Signature", ""))
        event = json.loads(body)
        events.append((round(time.time() - t0, 1), ok, event))
        kind = event.get("type")
        print(f"[{time.time() - t0:6.1f}s] {kind} sig={'ok' if ok else 'BAD'} "
              f"{event.get('stage', '')} {event.get('progress', '')} {event.get('message', '')}", flush=True)
        if kind in ("done", "error"):
            done.set()
        if kind in ("analysis", "error"):
            analysed.set()
        self.send_response(200 if ok else 401)
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *_):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Hook)
threading.Thread(target=server.serve_forever, daemon=True).start()
tunnel = subprocess.Popen(["cloudflared", "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{server.server_port}"],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
public = None
for line in tunnel.stdout:
    if m := re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line):
        public = m.group(0)
        break
threading.Thread(target=lambda: [None for _ in tunnel.stdout], daemon=True).start()
print("tunnel", public, flush=True)
time.sleep(5)  # quick tunnels need a moment before DNS resolves

s3 = boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                  aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"], aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
                  region_name="auto")
bucket = os.environ["R2_BUCKET"]
song, sid = f"smoke{uuid.uuid4().hex[:10]}", f"smoke{uuid.uuid4().hex[:10]}"
input_key, prefix = f"uploads/smoke/{song}/source", f"separations/{song}/{sid}"
s3.upload_file(audio, bucket, input_key)
payload = {"separationId": sid, "inputKey": input_key, "stems": stems, "outputPrefix": prefix,
           "callbackUrl": f"{public}/internal/modal/{sid}"}

try:
    separator = modal.Cls.from_name(os.getenv("TIMBREL_APP_NAME", "timbrel-separation"), "WebSeparator")()
    t0 = time.time()
    print("submitted", stems, flush=True)
    result = separator.run.remote(payload)
    gpu_returned = round(time.time() - t0, 1)
    print(f"[{gpu_returned:6.1f}s] GPU call returned {result}", flush=True)
    if not done.wait(900):
        print("TIMEOUT waiting for done callback")
    final = next((e for _, _, e in events if e.get("type") in ("done", "error")), None)
    print(json.dumps(final, indent=1)[:4000] if final else "no final event")
    # Split worker: chords/key/sections and FLAC exports follow done.
    if final and final.get("analysisPending") and not analysed.wait(300):
        print("TIMEOUT waiting for analysis callback")
    time.sleep(8)  # let FLAC uploads land before listing
    marks = {e.get("type"): t for t, _, e in events if e.get("type") != "progress"}
    print("TIMELINE", json.dumps({**marks, "gpuReturned": gpu_returned}))
    listing = s3.list_objects_v2(Bucket=bucket, Prefix=prefix + "/").get("Contents", [])
    for obj in listing:
        print(f"  {obj['Size']:>10}  {obj['Key'][len(prefix) + 1:]}")
    print("signatures all valid:", all(ok for _, ok, _ in events), "events:", len(events))
finally:
    keys = [o["Key"] for o in s3.list_objects_v2(Bucket=bucket, Prefix=prefix + "/").get("Contents", [])] + [input_key]
    for i in range(0, len(keys), 1000):
        s3.delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in keys[i:i + 1000]]})
    tunnel.terminate()
    server.shutdown()
