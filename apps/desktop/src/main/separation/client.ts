/** Private HTTP client. Authentication and audio transfers stay in main. */
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { request as httpsRequest } from 'node:https'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import {
  emptyFeatures,
  isStemKind,
  validateModalStems,
  type DetectedFeatures,
  type StemKind
} from '@timbrel/core'
import type { ImportStage } from '../../shared/ipc'
import { modalConnection } from './settings'

const MODEL = 'mvsep-mega53-v1-msst0.1.0-timbrel1'
const MAX_AUDIO_BYTES = 100 * 1024 * 1024
const MAX_STEM_BYTES = 180 * 1024 * 1024
type Progress = (stage: ImportStage, progress: number, message?: string) => void
interface Manifest {
  version: 1
  model: string
  durationSec: number
  sampleRate: number
  mixGain: number
  processingSeconds: number
  stems: Partial<Record<StemKind, { bytes: number; sha256: string }>>
  features: DetectedFeatures
}

function validateManifest(value: unknown, selected: StemKind[]): Manifest {
  const m = value as Manifest
  if (
    !m ||
    m.version !== 1 ||
    m.model !== MODEL ||
    !Number.isFinite(m.durationSec) ||
    m.durationSec <= 0 ||
    m.durationSec > 600 ||
    m.sampleRate !== 44100 ||
    !Number.isFinite(m.mixGain) ||
    m.mixGain <= 0 ||
    m.mixGain > 1 ||
    !m.stems ||
    typeof m.stems !== 'object'
  )
    throw new Error('Modal returned an incompatible result.')
  const expected = new Set([...selected, 'other'])
  if (Object.keys(m.stems).length !== expected.size)
    throw new Error('Modal returned an incomplete instrument set.')
  for (const [kind, file] of Object.entries(m.stems)) {
    if (
      !isStemKind(kind) ||
      !expected.has(kind) ||
      !file ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes < 4 ||
      file.bytes > MAX_STEM_BYTES ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    )
      throw new Error('Modal returned invalid stem metadata.')
  }
  const f = m.features
  if (
    !f ||
    !Array.isArray(f.beatTimes) ||
    !Array.isArray(f.downbeatTimes) ||
    ![...f.beatTimes, ...f.downbeatTimes].every(
      (t) => Number.isFinite(t) && t >= 0 && t <= m.durationSec
    ) ||
    !(f.bpm === null || (Number.isFinite(f.bpm) && f.bpm > 0)) ||
    !(f.key === null || typeof f.key === 'string')
  )
    m.features = emptyFeatures()
  return m
}

async function checkedResponse(url: string, headers: Record<string, string>): Promise<Response> {
  const response = await fetch(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(120_000)
  })
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new Error(
        'Modal rejected the token, or the workspace has reached its budget. Check Instruments and Modal billing.'
      )
    throw new Error(`Modal request failed (${response.status}). Your existing stems are safe.`)
  }
  return response
}

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Empty Modal response.')
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.length
      if (bytes > 2 * 1024 * 1024) throw new Error('Modal response is too large.')
      chunks.push(chunk.value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } finally {
    await reader.cancel().catch(() => {})
  }
}

/** Stream uploads instead of duplicating a song across Electron IPC. */
async function upload(
  url: string,
  file: string,
  headers: Record<string, string>,
  progress: Progress
): Promise<{ jobId: string }> {
  const size = (await stat(file)).size
  if (size === 0 || size > MAX_AUDIO_BYTES)
    throw new Error('Cloud separation accepts audio files up to 100 MB.')
  return new Promise((resolve, reject) => {
    const request = httpsRequest(
      url,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': size }
      },
      (response) => {
        let data = ''
        response.on('data', (chunk: Buffer) => {
          data += chunk.toString('utf8')
          if (data.length > 65536) request.destroy(new Error('Invalid Modal upload response.'))
        })
        response.on('error', reject)
        response.on('end', () => {
          try {
            if (response.statusCode !== 200)
              throw new Error(
                `Modal upload failed (${response.statusCode}). Check your token and workspace budget.`
              )
            const result = JSON.parse(data) as { jobId: string }
            if (!/^[a-f0-9]{64}$/.test(result.jobId)) throw new Error('Invalid Modal job ID.')
            resolve(result)
          } catch (error) {
            reject(error)
          }
        })
      }
    )
    const timeout = setTimeout(
      () =>
        request.destroy(
          new Error(
            'Modal upload timed out. Reconnect to resume; the app will not automatically submit another job.'
          )
        ),
      150_000
    )
    request.on('close', () => clearTimeout(timeout))
    request.on('error', reject)
    let sent = 0
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        sent += chunk.length
        progress('uploading', sent / size, 'Uploading to your private Modal service')
        callback(null, chunk)
      }
    })
    void pipeline(createReadStream(file), meter, request).catch(reject)
  })
}

export async function checkConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const { endpoint, headers } = await modalConnection()
    const health = (await readJson(await checkedResponse(`${endpoint}/health`, headers))) as {
      model?: string
    }
    if (health.model !== MODEL)
      throw new Error('The endpoint is not running the expected Timbrel model.')
    return { ok: true, message: 'Connected to your private Modal L4 service.' }
  } catch (error) {
    return { ok: false, message: (error as Error).message }
  }
}

export async function runModalSeparation(
  inputPath: string,
  songDirectory: string,
  requested: StemKind[],
  progress: Progress
): Promise<{ manifest: Manifest; directory: string; stems: StemKind[] }> {
  const selected = validateModalStems(requested)
  const { endpoint, headers } = await modalConnection()
  const sourceHash = createHash('sha256')
  for await (const chunk of createReadStream(inputPath)) sourceHash.update(chunk)
  const cacheKey = createHash('sha256')
    .update(MODEL)
    .update(sourceHash.digest())
    .update(JSON.stringify(selected))
    .digest('hex')
  const directory = `separations/${cacheKey}`
  const destination = join(songDirectory, directory)
  try {
    const manifest = validateManifest(
      JSON.parse(await readFile(join(destination, 'result.json'), 'utf8')),
      selected
    )
    for (const [kind, file] of Object.entries(manifest.stems)) {
      if ((await stat(join(destination, 'stems', `${kind}.flac`))).size !== file!.bytes)
        throw new Error('Cached stem changed.')
    }
    return { manifest, directory, stems: Object.keys(manifest.stems) as StemKind[] }
  } catch {
    /* missing/incomplete local cache: resume the idempotent remote job */
  }

  const parameters = new URLSearchParams({ stems: JSON.stringify(selected), retry: 'true' })
  progress('uploading', 0, 'Uploading to Modal')
  const { jobId } = await upload(`${endpoint}/jobs?${parameters}`, inputPath, headers, progress)
  const deadline = Date.now() + 25 * 60_000
  let manifest: Manifest | undefined
  while (Date.now() < deadline) {
    const status = (await readJson(
      await checkedResponse(`${endpoint}/jobs/${jobId}`, headers)
    )) as {
      status: string
      result?: unknown
      stage?: ImportStage
      progress?: number
      message?: string
    }
    if (status.status === 'done') {
      manifest = validateManifest(status.result, selected)
      break
    }
    if (status.status === 'error') throw new Error(status.message || 'Modal separation failed.')
    const stage = ['loading-model', 'separating', 'encoding', 'detecting-features'].includes(
      status.stage ?? ''
    )
      ? status.stage!
      : 'loading-model'
    progress(stage, Math.max(0, Math.min(1, status.progress ?? 0)), status.message)
    await delay(4000)
  }
  if (!manifest)
    throw new Error(
      'Modal is still processing. Try this selection again to reconnect without submitting a duplicate job.'
    )

  const temporary = `${destination}.download-${randomUUID()}`
  await mkdir(join(temporary, 'stems'), { recursive: true })
  try {
    const files = Object.entries(manifest.stems)
    for (const [index, [kind, expected]] of files.entries()) {
      const response = await checkedResponse(
        `${endpoint}/jobs/${jobId}/files/${kind}.flac`,
        headers
      )
      if (!response.body) throw new Error(`Missing ${kind} audio.`)
      const digest = createHash('sha256')
      let bytes = 0
      const meter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          bytes += chunk.length
          if (bytes > expected!.bytes)
            return callback(new Error('Stem download exceeded its expected size.'))
          digest.update(chunk)
          progress(
            'downloading-stems',
            (index + bytes / expected!.bytes) / files.length,
            `Downloading ${kind}`
          )
          callback(null, chunk)
        }
      })
      await pipeline(
        Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
        meter,
        createWriteStream(join(temporary, 'stems', `${kind}.flac`))
      )
      if (bytes !== expected!.bytes || digest.digest('hex') !== expected!.sha256)
        throw new Error('Stem download failed its integrity check. Try reconnecting.')
    }
    // Peaks are an optional cache; the renderer can regenerate them locally.
    try {
      const peaks = await readJson(
        await checkedResponse(`${endpoint}/jobs/${jobId}/files/peaks.json`, headers)
      )
      await writeFile(join(temporary, 'peaks.json'), JSON.stringify(peaks))
    } catch {
      /* no impact on the audio */
    }
    await writeFile(join(temporary, 'result.json'), JSON.stringify(manifest))
    await rm(destination, { recursive: true, force: true })
    await rename(temporary, destination)
    return { manifest, directory, stems: Object.keys(manifest.stems) as StemKind[] }
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}
