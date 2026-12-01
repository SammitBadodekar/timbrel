"""Exercise a deployed service with an eight-second synthetic mix.

Uses one GPU job unless this exact fixture and selection are already cached.
Run with the sidecar venv: python -m cloud.smoke cloud/.connection.json
The private JSON contains endpoint, Modal-Key and Modal-Secret.
"""
import hashlib
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf

from cloud.contracts import MODEL_VERSION, job_key, validate_stems


def main():
    connection = json.loads(Path(sys.argv[1]).read_text())
    endpoint = connection['endpoint'].rstrip('/')
    parsed = urllib.parse.urlparse(endpoint)
    if parsed.scheme != 'https' or not parsed.hostname.endswith('.modal.run'):
        raise ValueError('Expected a private Modal endpoint.')
    headers = {name: connection[name] for name in ('Modal-Key', 'Modal-Secret')}
    output = Path('cloud/test-output')
    output.mkdir(exist_ok=True)

    def request(path, data=None, authenticated=True):
        req = urllib.request.Request(endpoint + path, data=data, headers=headers if authenticated else {})
        with urllib.request.urlopen(req, timeout=150) as response:
            return response.read()

    try:
        request('/health', authenticated=False)
        raise AssertionError('Endpoint accepted an unauthenticated request.')
    except urllib.error.HTTPError as error:
        assert error.code in (401, 403), error.code
    health = json.loads(request('/health'))
    assert health['model'] == MODEL_VERSION
    assert health['gpu'] == 'L4'
    print('PASS: private authentication and model health', flush=True)
    invalid = urllib.parse.urlencode({'stems': '["guitar","acoustic-guitar"]'})
    try:
        request('/jobs?' + invalid, b'not audio')
        raise AssertionError('Overlapping output categories were accepted.')
    except urllib.error.HTTPError as error:
        assert error.code == 400, error.code
    print('PASS: invalid selection rejected before GPU submission', flush=True)

    sr = 44100
    t = np.arange(8 * sr) / sr
    envelope = np.exp(-4 * (t % .5)) * np.minimum(1, (t % .5) * 120)
    pluck = sum(np.sin(2 * np.pi * f * t) / (i + 1) for i, f in enumerate([110, 220, 330, 440])) * envelope
    electric = np.tanh(2 * np.sin(2 * np.pi * 164.81 * t) + np.sin(2 * np.pi * 246.94 * t))
    mix = np.stack([.13 * pluck + .07 * electric, .1 * pluck + .1 * electric], axis=1)
    source = output / 'Timbrel guitar smoke test.wav'
    sf.write(source, mix, sr, subtype='PCM_24')
    mix, _ = sf.read(source, dtype='float32', always_2d=True)
    audio = source.read_bytes()
    stems = validate_stems(['vocals', 'drums', 'bass', 'acoustic-guitar', 'electric-guitar', 'piano'])
    query = urllib.parse.urlencode({'stems': json.dumps(stems), 'retry': 'true'})
    started = time.monotonic()
    submitted = json.loads(request('/jobs?' + query, audio))
    key = submitted['jobId']
    assert key == job_key(audio, stems)
    print('Submitted fixture; cached:', submitted.get('cached'), flush=True)
    deadline = time.monotonic() + 25 * 60
    previous = None
    while time.monotonic() < deadline:
        state = json.loads(request('/jobs/' + key))
        if state['status'] == 'done':
            manifest = state['result']
            break
        if state['status'] == 'error':
            raise RuntimeError(state['message'])
        message = state.get('message', state.get('stage', 'waiting'))
        if message != previous:
            print(message, flush=True)
            previous = message
        time.sleep(4)
    else:
        raise TimeoutError('GPU job exceeded smoke-test deadline.')
    assert set(manifest['stems']) == set(stems) | {'other'}
    total = np.zeros_like(mix)
    for stem, metadata in manifest['stems'].items():
        data = request(f'/jobs/{key}/files/{stem}.flac')
        assert len(data) == metadata['bytes']
        assert hashlib.sha256(data).hexdigest() == metadata['sha256']
        dest = output / f'{stem}.flac'
        dest.write_bytes(data)
        decoded, rate = sf.read(dest, dtype='float32', always_2d=True)
        assert rate == sr and decoded.shape == mix.shape
        assert np.isfinite(decoded).all() and np.abs(decoded).max() <= 1
        total += decoded
    error = float(np.abs(total - mix * manifest['mixGain']).max())
    assert error < 2e-6, error
    print('PASS: seven FLAC stems, hashes, alignment, finite samples, reconstructed mix; max error:', error, flush=True)
    peaks = json.loads(request(f'/jobs/{key}/files/peaks.json'))
    assert set(peaks['stems']) == set(manifest['stems'])
    assert all(len(value) == 2000 for value in peaks['stems'].values())
    repeated = json.loads(request('/jobs?' + query, audio))
    assert repeated['jobId'] == key and repeated['cached'] is True
    print('PASS: repeated submission returns cached result without another GPU job', flush=True)
    manifest['smokeElapsedSeconds'] = round(time.monotonic() - started, 2)
    (output / 'result.json').write_text(json.dumps(manifest, indent=2))
    print('GPU processing seconds:', manifest['processingSeconds'], 'Total seconds:', manifest['smokeElapsedSeconds'], flush=True)


if __name__ == '__main__':
    main()
