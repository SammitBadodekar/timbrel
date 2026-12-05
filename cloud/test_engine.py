import hashlib
import hmac
import json
import os
import subprocess
import sys
import tempfile
import threading
import types
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
import numpy as np
from cloud.contracts import CATALOG, MODEL_VERSION, job_key, refiners_for, validate_stems
from cloud.engine import combine_stems, complete_mix, peaks, plan_stems, decode_file, refine_stems, refiner_manifest, separate_file, separate_decoded, run
from cloud.refiners import REFINERS, run_refiner
from cloud.web_job import Callbacks, callback_headers, result_manifest, run_web_job, validate_web_job


class ContractsTest(unittest.TestCase):
    def test_all_53_model_categories_available(self):
        self.assertEqual(len([k for k, v in CATALOG.items() if v['modelName']]), 53)
        self.assertEqual(CATALOG['vocals']['modelName'], 'vocal')

    def test_reject_overlapping_parents(self):
        for stems in [['guitar', 'acoustic-guitar'], ['vocals', 'back-vocal'], ['keys', 'piano'], ['wind', 'flute'], ['piano', 'piano'], ['other']]:
            with self.subTest(stems=stems), self.assertRaises(ValueError):
                validate_stems(stems)
        self.assertEqual(set(validate_stems(['acoustic-guitar', 'electric-guitar'])), {'acoustic-guitar', 'electric-guitar'})

    def test_idempotency_independent_of_picker_order(self):
        self.assertEqual(job_key(b'audio', ['piano', 'vocals']), job_key(b'audio', ['vocals', 'piano']))
        self.assertNotEqual(job_key(b'audio', ['piano']), job_key(b'new audio', ['piano']))
        self.assertNotEqual(job_key(b'audio', ['piano']), job_key(b'audio', ['vocals']))


class AudioTest(unittest.TestCase):
    def test_remainder_and_common_gain_preserve_mix_without_clipping(self):
        rng = np.random.default_rng(42)
        mix = rng.uniform(-.7, .7, (2, 6000)).astype(np.float32)
        sources = {'acoustic-guitar': mix * 4, 'electric-guitar': mix * 2}
        output, gain = complete_mix(mix, sources)
        self.assertLess(gain, 1)
        np.testing.assert_allclose(sum(output.values()), mix * gain, atol=1e-6)
        self.assertTrue(all(np.abs(x).max() <= 1 for x in output.values()))
        self.assertNotIn('guitar', output)

    def test_invalid_predictions_fail_before_encoding(self):
        with self.assertRaises(ValueError):
            complete_mix(np.zeros((2, 100)), {'piano': np.full((2, 100), np.nan)})
        with self.assertRaises(ValueError):
            complete_mix(np.zeros((2, 100)), {'piano': np.zeros((2, 50))})

    def test_peaks_short_clips_and_silence(self):
        self.assertEqual(peaks(np.zeros((2, 10))), [0.0] * 2000)
        value = np.zeros((2, 10)); value[1, 9] = .9
        self.assertAlmostEqual(max(peaks(value)), .9)
        self.assertEqual(len(peaks(value)), 2000)



class AdapterTest(unittest.TestCase):
    def test_path_adapter_keeps_loaded_model_and_request_config_isolated(self):
        import torch
        import soundfile as sf
        from types import SimpleNamespace

        class Config(SimpleNamespace):
            def get(self, key, default):
                return getattr(self, key, default)

        base = torch.nn.Module()
        base.mask_estimators = [None] * 53
        config = SimpleNamespace(training=SimpleNamespace(instruments=[v['modelName'] for v in CATALOG.values() if v['modelName']], target_instrument='unused'),
                                 inference=Config(batch_size=1, num_overlap=2, chunk_size=882000))
        separator = Mock(device='cuda:0', _model=base, _config=config)
        separator.__enter__ = Mock(return_value=separator)
        separator.__exit__ = Mock()
        calls = []

        def demix(configuration, wrapper, mix, device, model_type, pbar):
            calls.append(configuration)
            self.assertIs(wrapper.base, base)
            self.assertEqual(configuration.inference.chunk_size, 882000)
            return {name: mix * .25 for name in configuration.training.instruments}

        modules = {'msst': types.SimpleNamespace(Separator=Mock(return_value=separator)),
                   'msst.utils': types.ModuleType('msst.utils'), 'msst.utils.model_utils': types.SimpleNamespace(demix=demix)}
        with patch.dict(sys.modules, modules), tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'source.wav'
            sf.write(source, np.ones((4410, 2), dtype=np.float32) * .1, 44100, subtype='FLOAT')
            reports = []
            output, sr, mix, gain = separate_file(source, ['piano'], lambda *args: reports.append(args))
            self.assertEqual(sr, 44100)
            self.assertEqual(list(output), ['piano', 'other'])
            np.testing.assert_allclose(sum(output.values()), mix * gain, atol=1e-7)
            separator.__exit__.assert_called_once()
            separator.__exit__.reset_mock()
            separate_decoded(mix, sr, ['bass'], lambda *args: None, separator=separator, batch_size=4, num_overlap=2)
            separator.__exit__.assert_not_called()
            self.assertEqual(calls[-1].inference.batch_size, 4)
            self.assertEqual(config.inference.batch_size, 1)
            self.assertEqual(len(config.training.instruments), 53)
            self.assertEqual(reports[0], ('loading-model', .05, 'Decoding audio'))

    def test_duration_rejected_before_decode_or_model_load(self):
        for duration in (601, 0, float("nan"), float("inf")):
            with self.subTest(duration=duration), patch('cloud.engine.subprocess.run', return_value=Mock(stdout=json.dumps({'format': {'duration': duration}}))) as process, self.assertRaises(ValueError):
                decode_file(Path('input.audio'), lambda *args: None)
            self.assertEqual(process.call_count, 1)

    def test_desktop_encoder_bytes_and_manifest_unchanged(self):
        import soundfile as sf
        from sidecar.timbrel_sidecar import features
        from sidecar import timbrel_sidecar

        mix = np.stack([np.sin(np.arange(4410) * .1) * .4] * 2).astype(np.float32)
        sources, gain = complete_mix(mix, {'piano': mix * .25})
        detected = {'bpm': 120, 'key': 'C major', 'beatTimes': [0], 'downbeatTimes': [0]}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(sys.modules, {'timbrel_sidecar': timbrel_sidecar, 'timbrel_sidecar.features': features}), \
                patch('cloud.engine.separate_file', return_value=(sources, 44100, mix, gain)) as core, \
                patch.object(features, 'detect_features', return_value=detected), patch('cloud.engine.time.monotonic', side_effect=[0, 1]):
            output_dir = Path(tmp) / 'desktop'
            result = run(b'original upload', ['piano'], output_dir, lambda *args: None)
            self.assertEqual(core.call_args.args[0].name, 'input.audio')
            self.assertEqual(set(result), {'version', 'model', 'durationSec', 'sampleRate', 'mixGain', 'stems', 'features', 'processingSeconds'})
            self.assertEqual(result['features'], detected)
            for kind, value in sources.items():
                reference = Path(tmp) / f'{kind}.flac'
                sf.write(reference, value.T, 44100, subtype='PCM_24', format='FLAC')
                actual = output_dir / 'stems' / f'{kind}.flac'
                self.assertEqual(actual.read_bytes(), reference.read_bytes())
                self.assertEqual(result['stems'][kind], {'bytes': actual.stat().st_size, 'sha256': hashlib.sha256(actual.read_bytes()).hexdigest()})
            self.assertEqual(json.loads((output_dir / 'result.json').read_text()), result)


class BatchSizeTest(unittest.TestCase):
    def test_batch_size_follows_gpu_memory(self):
        from cloud.engine import batch_size_for
        gb = 2**30
        self.assertEqual([batch_size_for(m * gb) for m in (15, 22.5, 24, 40, 48, 80)], [1, 2, 2, 4, 4, 4])
        self.assertEqual(batch_size_for(80 * gb, "3"), 3)
        self.assertEqual(batch_size_for(8 * gb, "0"), 1)
        self.assertEqual(batch_size_for(8 * gb, " AUTO "), 1)


class Stage2Test(unittest.TestCase):
    """Derived stems: second-stage refiners and sums of Mega 53 heads."""

    def test_catalog_derived_entries_are_consistent(self):
        from cloud.download import REFINER_ASSETS

        files = {name: sha for _, name, sha in REFINER_ASSETS}
        for spec in REFINERS.values():
            for name in (spec['config'], spec['checkpoint']):
                self.assertIn(name, files)
                self.assertEqual(len(files[name]), 64)
        for kind, entry in CATALOG.items():
            with self.subTest(kind=kind):
                if 'refine' in entry:
                    refine = entry['refine']
                    self.assertIsNone(entry['modelName'])
                    self.assertTrue(CATALOG[refine['from']]['modelName'])
                    self.assertTrue(set(refine['outputs']) <= set(REFINERS[refine['model']]['outputs']))
                if 'sum' in entry:
                    self.assertIsNone(entry['modelName'])
                    self.assertTrue(all(CATALOG[part]['modelName'] and kind in CATALOG[part]['parents'] for part in entry['sum']))
                for related in entry['parents'] + entry.get('conflicts', []):
                    self.assertIn(related, CATALOG)

    def test_overlaps_cover_conflicting_siblings(self):
        for stems in [['male-vocal', 'lead-vocal'], ['female-vocal', 'back-vocal'], ['male-vocal', 'vocals'],
                      ['lead-guitar', 'electric-guitar'], ['rhythm-guitar', 'acoustic-guitar'], ['lead-guitar', 'guitar'],
                      ['cymbals', 'drums'], ['cymbals', 'percussion'], ['reeds', 'saxophone'], ['reeds', 'wind'], ['reeds', 'woodwind']]:
            with self.subTest(stems=stems), self.assertRaises(ValueError):
                validate_stems(stems)
        full = ['male-vocal', 'female-vocal', 'kick', 'snare', 'toms', 'hh', 'cymbals', 'lead-guitar', 'rhythm-guitar', 'reeds', 'flute', 'bass']
        self.assertEqual(set(validate_stems(full)), set(full))
        self.assertEqual(refiners_for(validate_stems(full)), ['drumsep', 'lead-rhythm', 'male-female'])

    def test_plan_pulls_hidden_heads_once(self):
        heads, sources = plan_stems(validate_stems(['reeds', 'cymbals', 'kick', 'male-vocal', 'female-vocal']))
        self.assertEqual(set(heads), {'saxophone', 'clarinet', 'oboe', 'bassoon', 'drums', 'kick', 'vocals'})
        self.assertEqual(sources, {'drumsep': 'drums', 'male-female': 'vocals'})
        self.assertEqual(plan_stems(['piano']), (['piano'], {}))

    def test_combine_sums_parts_and_refiner_outputs(self):
        one = np.ones((2, 8), dtype=np.float32)
        base = {kind: one * (i + 1) for i, kind in enumerate(['saxophone', 'clarinet', 'oboe', 'bassoon', 'drums', 'bass'])}
        refined = {'drumsep': {'ride': one * .25, 'crash': one * .5, 'kick': one}}
        sources = combine_stems(['bass', 'cymbals', 'reeds'], base, refined)
        np.testing.assert_allclose(sources['reeds'], one * 10)
        np.testing.assert_allclose(sources['cymbals'], one * .75)
        np.testing.assert_allclose(sources['bass'], one * 6)

    def test_refiners_load_once_and_only_owned_ones_close(self):
        loaded = []

        class Fake:
            def __init__(self, name):
                self.name, self.closed = name, False

            def separate(self, audio):
                return {output: audio * .5 for output in REFINERS[self.name]['outputs']}

            def close(self):
                self.closed = True

        def load(name):
            loaded.append(Fake(name))
            return loaded[-1]

        audio = {'drums': np.ones((2, 16), dtype=np.float32), 'vocals': np.ones((2, 16), dtype=np.float32)}
        preloaded = Fake('male-female')
        refined = refine_stems(audio, {'drumsep': 'drums', 'male-female': 'vocals'}, lambda *args: None, {'male-female': preloaded}, load=load)
        self.assertEqual([fake.name for fake in loaded], ['drumsep'])
        self.assertTrue(loaded[0].closed)
        self.assertFalse(preloaded.closed)
        self.assertEqual(set(refined['drumsep']), set(REFINERS['drumsep']['outputs']))

    def test_run_refiner_normalises_shapes_and_rejects_nan(self):
        audio = np.ones((2, 100), dtype=np.float32)
        short = Mock(separate=Mock(return_value={'male': np.ones((2, 90)), 'female': np.ones(120)}))
        outputs, _ = run_refiner(short, 'male-female', audio)
        self.assertEqual({k: v.shape for k, v in outputs.items()}, {'male': (2, 100), 'female': (2, 100)})
        self.assertEqual(outputs['male'][:, 95].tolist(), [0, 0])
        broken = Mock(separate=Mock(return_value={'male': np.full((2, 100), np.nan), 'female': audio}))
        with self.assertRaises(ValueError):
            run_refiner(broken, 'male-female', audio)

    def test_job_keys_unchanged_for_mega53_only_selections(self):
        import hashlib as h
        legacy = h.sha256(MODEL_VERSION.encode() + json.dumps(['vocals', 'piano'], separators=(',', ':')).encode() + b'audio').hexdigest()
        self.assertEqual(job_key(b'audio', ['piano', 'vocals']), legacy)
        self.assertNotEqual(job_key(b'audio', ['bass', 'cymbals']), job_key(b'audio', ['bass', 'kick']))
        self.assertEqual(refiner_manifest(['piano']), {})
        self.assertEqual(refiner_manifest(['cymbals']), {'refiners': [REFINERS['drumsep']['version']]})

    def test_separate_decoded_runs_hidden_heads_then_refiners(self):
        import torch
        from types import SimpleNamespace

        class Config(SimpleNamespace):
            def get(self, key, default):
                return getattr(self, key, default)

        base = torch.nn.Module()
        base.mask_estimators = [None] * 53
        config = SimpleNamespace(training=SimpleNamespace(instruments=[v['modelName'] for v in CATALOG.values() if v['modelName']], target_instrument=None),
                                 inference=Config(batch_size=1, num_overlap=2))
        separator = Mock(device='cuda:0', _model=base, _config=config)
        requested = []

        def demix(configuration, wrapper, mix, device, model_type, pbar):
            requested.extend(configuration.training.instruments)
            return {name: mix * .05 for name in configuration.training.instruments}

        drumsep = Mock(separate=lambda audio: {output: audio * .1 for output in REFINERS['drumsep']['outputs']})
        modules = {'msst': types.SimpleNamespace(Separator=Mock()), 'msst.utils': types.ModuleType('msst.utils'),
                   'msst.utils.model_utils': types.SimpleNamespace(demix=demix)}
        mix = np.full((2, 4410), .2, dtype=np.float32)
        with patch.dict(sys.modules, modules):
            output, _, _, gain = separate_decoded(mix, 44100, ['reeds', 'cymbals'], lambda *args: None, separator=separator, refiners={'drumsep': drumsep})
        self.assertEqual(set(requested), {'drums', 'saxophone', 'clarinet', 'oboe', 'bassoon'})
        self.assertEqual(list(output), ['cymbals', 'reeds', 'other'])
        np.testing.assert_allclose(output['reeds'], mix * .2 * gain, atol=1e-7)
        np.testing.assert_allclose(output['cymbals'], mix * .05 * .2 * gain, atol=1e-7)
        np.testing.assert_allclose(sum(output.values()), mix * gain, atol=1e-6)
        drumsep.close.assert_not_called()


class WebJobTest(unittest.TestCase):
    payload = {'separationId': 'sep1', 'inputKey': 'uploads/user1/song1/source', 'stems': ['piano'],
               'outputPrefix': 'separations/song1/sep1', 'callbackUrl': 'https://api.example/internal/modal/sep1'}

    def test_hmac_signs_timestamp_dot_exact_raw_utf8(self):
        raw = b'{"type":"progress","message":"A song"}'
        stamp, secret = 1780000000, 'test secret'
        headers = callback_headers(raw, secret, stamp)
        expected = hmac.new(secret.encode(), b'1780000000.' + raw, hashlib.sha256).hexdigest()
        self.assertEqual(headers['X-Timbrel-Signature'], 'sha256=' + expected)
        self.assertEqual(headers['X-Timbrel-Timestamp'], str(stamp))
        self.assertNotEqual(headers['X-Timbrel-Signature'], callback_headers(raw + b' ', secret, stamp)['X-Timbrel-Signature'])

    def test_callbacks_throttle_progress_and_retry_terminal_five_times(self):
        callbacks = Callbacks(self.payload['callbackUrl'], 'secret')
        with patch('cloud.web_job.time.monotonic', side_effect=[0, 1, 2, 3, 4]), patch.object(callbacks, 'send') as send:
            for value in [.5, .6, .3, .8, .9]:
                callbacks.progress('separating', value, 'Working')
            self.assertEqual(send.call_count, 3)
            self.assertEqual([call.args[0]['progress'] for call in send.call_args_list], [.5, .5, .9])
        response = Mock(status=200)
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock()
        with patch('cloud.web_job.urllib.request.urlopen', side_effect=[OSError('offline')] * 5 + [response]) as post, \
                patch('cloud.web_job.time.sleep') as sleep, patch('cloud.web_job.time.time', return_value=1780000000):
            callbacks.send({'type': 'error', 'message': 'Try again'})
            self.assertEqual(post.call_count, 6)
            self.assertEqual([call.args[0] for call in sleep.call_args_list], [1, 2, 4, 8, 16])
            request = post.call_args.args[0]
            self.assertEqual(request.get_header('X-timbrel-signature'), callback_headers(request.data, 'secret', 1780000000)['X-Timbrel-Signature'])

    def test_manifest_matches_web_contract(self):
        mix = np.zeros((2, 44100))
        result = result_manifest({'piano': mix, 'other': mix}, 44100, mix, .75, 12.345, {'separate': 5})
        self.assertEqual(result, {'version': 1, 'model': 'mvsep-mega53-v1-msst0.1.0-timbrel1', 'durationSec': 1,
                                  'sampleRate': 44100, 'mixGain': .75, 'stems': ['piano', 'other'],
                                  'processingSeconds': 12.35, 'timings': {'separate': 5}})

    def test_request_validation(self):
        self.assertEqual(validate_web_job(self.payload), self.payload)
        for change in [{'stems': ['other']}, {'stems': ['guitar', 'electric-guitar']}, {'outputPrefix': 'separations/other/sep1'},
                       {'inputKey': 'uploads/u/../source'}, {'callbackUrl': 'file:///secret'}, {'separationId': ''}]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                validate_web_job({**self.payload, **change})

    def _job_env(self, client, callbacks, extra=()):
        from contextlib import ExitStack
        stack = ExitStack()
        for item in [patch.dict(os.environ, {'R2_BUCKET': 'test', 'CALLBACK_SECRET': 'secret'}),
                     patch('cloud.web_job.r2_client', return_value=client), patch('cloud.web_job.transfer_config', return_value=Mock()),
                     patch('cloud.web_job.Callbacks.send', lambda self, value, retries=5: callbacks.append(value)), *extra]:
            stack.enter_context(item)
        return stack

    def _client(self, mix, uploads, lock=None, on_upload=None):
        import soundfile as sf
        client = Mock()
        client.head_object.return_value = {'ContentLength': 1000}
        client.download_file.side_effect = lambda bucket, key, path, **kw: sf.write(path, mix.T, 44100, format='WAV', subtype='FLOAT')

        def upload(path, bucket, key, ExtraArgs, Config):
            if on_upload:
                on_upload(key)
            uploads[key] = (Path(path).read_bytes(), ExtraArgs['ContentType'])
        client.upload_file.side_effect = upload
        return client

    def test_stems_play_before_analysis_and_flac_exports(self):
        import soundfile as sf

        uploads, callbacks = {}, []
        mix = np.stack([np.sin(np.arange(8820) * .1) * .4] * 2).astype(np.float32)
        beats = {'version': 1, 'bpm': 120.0, 'key': None, 'beatTimes': [0.0, .5], 'downbeatTimes': [0.0], 'chords': [], 'sections': []}
        full = {**beats, 'key': 'A minor', 'chords': [{'startSec': 0, 'endSec': .2, 'label': 'Am'}], 'sections': [{'startSec': 0, 'endSec': .2, 'label': 'A'}]}
        seen = {}

        def on_upload(key):
            if '/flac/' in key:
                self.assertTrue(any(c['type'] == 'done' for c in callbacks), 'FLAC uploads must follow done')

        def analyse(mix_arg, sources, sr, beat_model=None, beats=None):
            seen['beats'] = beats
            return full

        client = self._client(mix, uploads, on_upload=on_upload)
        with tempfile.TemporaryDirectory() as tmp, self._job_env(client, callbacks, [
                patch('cloud.engine.separate_decoded', return_value=({'piano': mix * .25}, 44100, mix, 1.0)),
                patch('cloud.analysis.beat_analysis', return_value=beats), patch('cloud.analysis.analyse', analyse)]):
            analysis = run_web_job(self.payload, tmp, object(), object())
            kinds = [c['type'] for c in callbacks if c['type'] != 'progress']
            self.assertEqual(kinds, ['done', 'analysis'])
            done = next(c for c in callbacks if c['type'] == 'done')
            self.assertTrue(done['analysisPending'])
            self.assertEqual(done['analysis'], beats)
            self.assertEqual(done['result']['stems'], ['piano', 'other'])
            self.assertEqual(callbacks[-1], {'type': 'analysis', 'analysis': full})
            self.assertEqual(analysis, full)
            self.assertEqual(seen['beats'], beats)  # the GPU beat grid is reused, not recomputed
            prefix = self.payload['outputPrefix'] + '/'
            for kind in ('piano', 'other'):
                self.assertEqual(uploads[prefix + f'stream/{kind}.webm'][1], 'audio/webm')
                self.assertEqual(sf.info(Path(tmp) / f'{kind}.flac').subtype, 'PCM_24')
                self.assertIn(prefix + f'flac/{kind}.flac', uploads)
            self.assertEqual(json.loads(uploads[prefix + 'analysis.json'][0]), full)
            manifest = json.loads(uploads[prefix + 'result.json'][0])
            self.assertIn('uploadFlac', manifest['timings'])
            self.assertEqual(manifest['timings']['parts'], 1)
            self.assertEqual(len(json.loads(uploads[prefix + 'peaks.json'][0])['stems']['piano']), 2000)

    def test_analysis_and_flac_failures_after_done_never_fail_the_song(self):
        uploads, callbacks = {}, []
        mix = np.stack([np.sin(np.arange(8820) * .1) * .4] * 2).astype(np.float32)
        beats = {'version': 1, 'bpm': None, 'key': None, 'beatTimes': [], 'downbeatTimes': [], 'chords': [], 'sections': []}

        def on_upload(key):
            if '/flac/' in key:
                raise OSError('export failed')

        client = self._client(mix, uploads, on_upload=on_upload)
        with tempfile.TemporaryDirectory() as tmp, self._job_env(client, callbacks, [
                patch('cloud.engine.separate_decoded', return_value=({'piano': mix * .25}, 44100, mix, 1.0)),
                patch('cloud.analysis.beat_analysis', return_value=beats),
                patch('cloud.analysis.analyse', side_effect=RuntimeError('librosa exploded')),
                patch('cloud.web_job.encode_stream', lambda path, values, sr: Path(path).write_bytes(b'opus')),
                self.assertLogs('cloud.web_job', level='ERROR')]):
            run_web_job(self.payload, tmp, object(), object())
        self.assertEqual([c['type'] for c in callbacks if c['type'] != 'progress'], ['done', 'analysis'])
        self.assertEqual(callbacks[-1]['analysis'], beats)  # beats-only, so the studio stops waiting

    def test_split_job_stitches_segments_and_recovers_a_lost_one(self):
        from cloud.web_job import publish_web_job, separate_segment

        sr = 44100
        n = sr * 4 + 77
        rng = np.random.default_rng(3)
        mix = (rng.standard_normal((2, n)) * .2).astype(np.float32)

        def fake_separate(mix_arg, sr_arg, stems, report, **kwargs):
            self.assertFalse(kwargs['complete'])
            return {'piano': mix_arg * .25}, sr_arg, mix_arg, 1.0

        for lose in (False, True):
            uploads, callbacks, calls = {}, [], []

            def runner(mix_bytes, channels, sr_arg, stems):
                calls.append(len(mix_bytes))
                if lose and len(calls) == 1:
                    raise RuntimeError('container lost')
                return separate_segment(mix_bytes, channels, sr_arg, stems, object())

            client = self._client(mix, uploads)
            extra = [patch('cloud.engine.separate_decoded', fake_separate),
                     patch('cloud.analysis.beat_analysis', return_value={'version': 1, 'beatTimes': []}),
                     patch('cloud.web_job.encode_stream', lambda path, values, sr: Path(path).write_bytes(b'opus'))]
            if lose:
                extra.append(self.assertLogs('cloud.web_job', level='ERROR'))
            with self.subTest(lose=lose), tempfile.TemporaryDirectory() as tmp, self._job_env(client, callbacks, extra):
                import soundfile as sf
                handoff = publish_web_job(self.payload, Path(tmp) / 'sep1', object(), object(), parts=lambda seconds: 3,
                                          segment_runner=runner, worker={'gpu': 'TEST'})
                self.assertEqual(len(calls), 2)
                self.assertEqual(handoff['result']['timings']['parts'], 3)
                self.assertEqual(handoff['result']['worker'], {'gpu': 'TEST'})
                gain = handoff['mixGain']
                piano = sf.read(Path(tmp) / 'sep1' / 'piano.flac', dtype='float32', always_2d=True)[0].T / gain
                other = sf.read(Path(tmp) / 'sep1' / 'other.flac', dtype='float32', always_2d=True)[0].T / gain
                np.testing.assert_allclose(piano, mix * .25, atol=2e-4)  # int16 transfer + 24-bit FLAC
                np.testing.assert_allclose(piano + other, mix, atol=2e-4)

    def test_segment_parts(self):
        from cloud.web_job import segment_parts
        self.assertEqual(segment_parts(300, 1, 75), 1)
        self.assertEqual(segment_parts(100, 4, 75), 1)
        self.assertEqual(segment_parts(160, 4, 75), 2)
        self.assertEqual(segment_parts(310, 4, 75), 4)
        self.assertEqual(segment_parts(600, 4, 75), 4)

    def test_failure_callback_is_friendly(self):
        callbacks = []
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {'CALLBACK_SECRET': 'secret'}), \
                patch('cloud.web_job.r2_client', side_effect=RuntimeError('sensitive stack trace')), \
                patch('cloud.web_job.Callbacks.send', lambda self, value, retries=5: callbacks.append(value)), \
                self.assertLogs('cloud.web_job', level='ERROR'), self.assertRaises(RuntimeError):
            run_web_job(self.payload, tmp, object(), object())
        self.assertEqual(callbacks[-1]['type'], 'error')
        self.assertNotIn('sensitive', callbacks[-1]['message'])

if __name__ == '__main__':
    unittest.main()
