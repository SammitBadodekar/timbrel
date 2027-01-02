/** Wires the renderer's requests to storage + the sidecar, and pushes
 *  separation progress back out. The one place the core loop is orchestrated. */
import { ipcMain, dialog, BrowserWindow } from 'electron'
import { basename, extname, join } from 'node:path'
import { existsSync } from 'node:fs'
import { mkdir, copyFile, writeFile, readFile, readdir, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import {
  createProjectFile,
  emptyFeatures,
  parseTrackFromYouTube,
  STEM_KINDS,
  LOCAL_STEM_KINDS,
  defaultMixerState,
  isStemKind,
  type Lyrics,
  type PeaksFile,
  type ProjectFile,
  type RoutingRig,
  type SpotifyTrack,
  type YtCandidate
} from '@timbrel/core'
import {
  IpcChannel,
  type ImportStage,
  type LoadedProject,
  type ProjectPatch,
  type SeparationEvent,
  type StartSeparationInput,
  type StartSeparationResult
} from '../shared/ipc'
import type { SidecarManager } from './sidecar/manager'
import * as songs from './storage/songs'
import * as playlists from './storage/playlists'
import * as settings from './storage/settings'
import { hashFile, songIdFromHash, songIdFromSpotify, songIdFromYoutube } from './lib/hash'
import { songDir, stemsDir, projectPath, peaksPath, lyricsPath, stemPath } from './lib/paths'
import { registerExportIpc } from './export/ipc'
import { registerSpotifyIpc } from './spotify/ipc'
import { matchYtTrack } from './spotify/download'
import { searchYouTube, downloadYtAudio } from './youtube/ytdlp'
import { fetchLyrics } from './lyrics/lrclib'
import { registerWizIpc } from './wiz'
import { readSeparationSettings, saveSeparationSettings } from './separation/settings'
import { checkConnection, runModalSeparation } from './separation/client'

export function registerIpc(sidecar: SidecarManager): void {
  registerExportIpc()
  registerSpotifyIpc()
  registerWizIpc()
  ipcMain.handle(IpcChannel.GetSeparationSettings, () => readSeparationSettings())
  ipcMain.handle(IpcChannel.SaveSeparationSettings, (_event, input) =>
    saveSeparationSettings(input)
  )
  ipcMain.handle(IpcChannel.CheckSeparationConnection, () => checkConnection())
  ipcMain.handle(
    IpcChannel.ReprocessSong,
    async (_event, songId: string): Promise<StartSeparationResult> => {
      try {
        const song = songs.get(songId)
        if (!song) throw new Error('Song not found.')
        if (separationJobs.has(songId)) throw new Error('This song is already being separated.')
        const config = await readSeparationSettings()
        if (config.provider !== 'modal')
          throw new Error('Choose Modal to extract more instruments.')
        const original = (await readdir(songDir(songId))).find((name) =>
          /^original\.[a-z0-9]+$/i.test(name)
        )
        if (!original)
          throw new Error('The original audio is missing. Import the source file again.')
        void runSeparationJob(sidecar, songId, join(songDir(songId), original), song.title)
        return { ok: true, songId, alreadyExists: false }
      } catch (error) {
        return { ok: false, error: (error as Error).message }
      }
    }
  )
  ipcMain.handle(IpcChannel.RestoreLocalSeparation, async (_event, songId: string) => {
    if (separationJobs.has(songId)) throw new Error('Wait for separation to finish first.')
    const loaded = await loadProject(songId)
    if (!loaded || !LOCAL_STEM_KINDS.every((kind) => existsSync(stemPath(songId, kind))))
      throw new Error('This song does not have a saved local six-stem version.')
    let originalProject = loaded.project
    try {
      originalProject = JSON.parse(
        await readFile(join(songDir(songId), 'local-project.json'), 'utf8')
      ) as ProjectFile
    } catch {
      /* older projects may not have a saved snapshot */
    }
    const restored = {
      ...originalProject,
      separation: undefined,
      mixer: { ...defaultMixerState(), ...originalProject.mixer },
      updatedAt: new Date().toISOString()
    }
    await writeFile(projectPath(songId), JSON.stringify(restored, null, 2))
    projectCache.set(songId, restored)
  })

  ipcMain.handle(IpcChannel.PickAudio, async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        {
          name: 'Audio',
          extensions: ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'oga', 'aac', 'aiff', 'aif']
        }
      ]
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle(
    IpcChannel.StartSeparation,
    async (_event, input: StartSeparationInput): Promise<StartSeparationResult> => {
      try {
        return await startSeparation(sidecar, input.filePath)
      } catch (err) {
        return { ok: false, error: (err as Error).message }
      }
    }
  )

  ipcMain.handle(
    IpcChannel.SpotifyImportTrack,
    async (_event, track: SpotifyTrack): Promise<StartSeparationResult> => {
      try {
        return await startSpotifyImport(sidecar, track)
      } catch (err) {
        return { ok: false, error: (err as Error).message }
      }
    }
  )

  ipcMain.handle(
    IpcChannel.SpotifyImportTracks,
    async (
      _event,
      tracks: SpotifyTrack[],
      playlistName: string | null
    ): Promise<StartSeparationResult[]> => startSpotifyImportBatch(sidecar, tracks, playlistName)
  )

  ipcMain.handle(IpcChannel.YoutubeSearch, async (_event, query: string) => {
    const q = query.trim()
    return q ? searchYouTube(q) : []
  })

  ipcMain.handle(
    IpcChannel.YoutubeImport,
    async (_event, video: YtCandidate): Promise<StartSeparationResult> => {
      try {
        return await startYoutubeImport(sidecar, video)
      } catch (err) {
        return { ok: false, error: (err as Error).message }
      }
    }
  )

  ipcMain.handle(
    IpcChannel.GetLyrics,
    async (_event, songId: string): Promise<Lyrics | null> => getLyrics(songId)
  )

  ipcMain.handle(IpcChannel.ListSongs, async () => songs.list())

  ipcMain.handle(IpcChannel.DeleteSong, async (_event, songId: string): Promise<void> => {
    if (separationJobs.has(songId))
      throw new Error('Wait for this song’s separation to finish before deleting it.')
    // Drop the index row first (FK cascade clears playlist memberships), then
    // remove the on-disk folder and any session caches keyed by this song.
    songs.remove(songId)
    projectCache.delete(songId)
    clearProgress(songId)
    await rm(songDir(songId), { recursive: true, force: true })
  })

  ipcMain.handle(IpcChannel.PlaylistList, async () => playlists.list())

  ipcMain.handle(IpcChannel.PlaylistGet, async (_event, playlistId: string) =>
    playlists.get(playlistId)
  )

  ipcMain.handle(IpcChannel.PlaylistCreate, async (_event, name: string) => {
    const id = `pl_${randomUUID()}`
    playlists.create(id, name.trim() || 'New playlist')
    // Return the fresh summary so the renderer can select it immediately.
    return playlists.list().find((p) => p.id === id)!
  })

  ipcMain.handle(
    IpcChannel.PlaylistRename,
    async (_event, playlistId: string, name: string): Promise<void> => {
      playlists.rename(playlistId, name.trim() || 'Untitled playlist')
    }
  )

  ipcMain.handle(
    IpcChannel.PlaylistDelete,
    async (_event, playlistId: string): Promise<void> => playlists.remove(playlistId)
  )

  ipcMain.handle(
    IpcChannel.PlaylistAddSongs,
    async (_event, playlistId: string, songIds: string[]): Promise<void> =>
      playlists.addSongs(playlistId, songIds)
  )

  ipcMain.handle(
    IpcChannel.PlaylistRemoveSong,
    async (_event, playlistId: string, songId: string): Promise<void> =>
      playlists.removeSong(playlistId, songId)
  )

  ipcMain.handle(
    IpcChannel.PlaylistReorder,
    async (_event, playlistId: string, orderedSongIds: string[]): Promise<void> =>
      playlists.reorder(playlistId, orderedSongIds)
  )

  ipcMain.handle(IpcChannel.LoadProject, async (_event, songId: string) => loadProject(songId))

  ipcMain.handle(
    IpcChannel.SaveProject,
    async (_event, songId: string, patch: ProjectPatch): Promise<void> => saveProject(songId, patch)
  )

  ipcMain.handle(
    IpcChannel.ReadPeaks,
    async (_event, songId: string): Promise<PeaksFile | null> => {
      try {
        return JSON.parse(await readFile(await activePeaksPath(songId), 'utf8')) as PeaksFile
      } catch {
        return null
      }
    }
  )

  ipcMain.handle(
    IpcChannel.SavePeaks,
    async (_event, songId: string, peaks: PeaksFile): Promise<void> => {
      await writeFile(await activePeaksPath(songId), JSON.stringify(peaks), 'utf8')
    }
  )

  ipcMain.handle(IpcChannel.GetRoutingRig, async () => settings.readRoutingRig())

  ipcMain.handle(
    IpcChannel.SaveRoutingRig,
    async (_event, rig: RoutingRig): Promise<void> => settings.writeRoutingRig(rig)
  )
}

async function startSeparation(
  sidecar: SidecarManager,
  filePath: string
): Promise<StartSeparationResult> {
  const hash = await hashFile(filePath)
  const existing = songs.findByHash(hash)

  // Dedup: the same track is never re-separated (DECISIONS.md → Storage).
  if (existing?.separatedAt) {
    return { ok: true, songId: existing.id, alreadyExists: true }
  }

  const songId = existing?.id ?? songIdFromHash(hash)
  const ext = extname(filePath).slice(1).toLowerCase() || 'audio'
  const originalDest = join(songDir(songId), `original.${ext}`)
  const title = basename(filePath, extname(filePath))
  const now = new Date().toISOString()

  await mkdir(stemsDir(songId), { recursive: true })
  await copyFile(filePath, originalDest)

  if (!existing) {
    songs.insert({
      id: songId,
      title,
      artist: null,
      durationSec: null,
      contentHash: hash,
      source: { type: 'local-upload', originalFilename: basename(filePath) },
      features: emptyFeatures(),
      createdAt: now,
      separatedAt: null
    })
  }

  // Run in the background; progress streams to the renderer via push events.
  void runSeparationJob(sidecar, songId, originalDest, title)

  return { ok: true, songId, alreadyExists: false }
}

/**
 * Spotify imports run through a serial queue: separation is heavy (one demucs
 * job at a time is all the machine comfortably fits) and a whole-playlist
 * import would otherwise fire dozens of concurrent downloads + separations.
 * `activeImports` prevents re-enqueueing a song that's already queued or
 * running (e.g. "Import all" clicked twice).
 */
let importQueue: Promise<void> = Promise.resolve()
const activeImports = new Set<string>()

function enqueueSpotifyImport(
  sidecar: SidecarManager,
  songId: string,
  track: SpotifyTrack,
  playlistId?: string
): void {
  if (activeImports.has(songId)) return
  activeImports.add(songId)
  importQueue = importQueue
    .then(() => runSpotifyImportJob(sidecar, songId, track, playlistId))
    .catch(() => {}) // job errors are broadcast inside the job, never rethrown
    .finally(() => activeImports.delete(songId))
}

/**
 * Import a Spotify track: derive a stable id (dedup), then queue it to match on
 * YouTube, download the audio, and hand off to the same separation pipeline as
 * a local upload. Returns immediately; progress streams over the
 * `SeparationEvent` channel keyed by the returned `songId`.
 */
async function startSpotifyImport(
  sidecar: SidecarManager,
  track: SpotifyTrack
): Promise<StartSeparationResult> {
  const songId = songIdFromSpotify({ isrc: track.isrc, spotifyId: track.id })
  const existing = songs.get(songId)

  // Dedup: the same recording is never re-downloaded or re-separated.
  if (existing?.separatedAt) {
    return { ok: true, songId, alreadyExists: true }
  }

  enqueueSpotifyImport(sidecar, songId, track)
  return { ok: true, songId, alreadyExists: false }
}

/**
 * Import a whole Spotify playlist (or Liked Songs): every not-yet-separated
 * track is queued serially, and when `playlistName` is set the songs are
 * mirrored into a local playlist of that name — reused if one already exists,
 * so re-running "Import all" tops up the same playlist instead of duplicating
 * it. Songs whose rows already exist join the playlist immediately; queued ones
 * join as their download lands (the membership row needs the song row first).
 */
function startSpotifyImportBatch(
  sidecar: SidecarManager,
  tracks: SpotifyTrack[],
  playlistName: string | null
): StartSeparationResult[] {
  let playlistId: string | undefined
  if (playlistName) {
    const existing = playlists.list().find((p) => p.name === playlistName)
    if (existing) {
      playlistId = existing.id
    } else {
      playlistId = `pl_${randomUUID()}`
      playlists.create(playlistId, playlistName)
    }
  }

  const enqueued = new Set<string>() // a playlist can hold the same recording twice
  return tracks.map((track): StartSeparationResult => {
    const songId = songIdFromSpotify({ isrc: track.isrc, spotifyId: track.id })
    const existing = songs.get(songId)
    if (playlistId && existing) playlists.addSongs(playlistId, [songId])
    if (existing?.separatedAt) {
      return { ok: true, songId, alreadyExists: true }
    }
    if (!enqueued.has(songId)) {
      enqueued.add(songId)
      enqueueSpotifyImport(sidecar, songId, track, playlistId)
    }
    return { ok: true, songId, alreadyExists: false }
  })
}

async function runSpotifyImportJob(
  sidecar: SidecarManager,
  songId: string,
  track: SpotifyTrack,
  playlistId?: string
): Promise<void> {
  const title = track.name
  const artist = track.artists.join(', ') || null
  try {
    await mkdir(songDir(songId), { recursive: true })

    broadcastProgress(songId, 'matching', 0, 'Finding audio…')
    const match = await matchYtTrack(track)
    if (!match) {
      throw new Error(`Couldn't find a matching source on YouTube for "${title}".`)
    }

    broadcastProgress(songId, 'downloading', 0, 'Downloading…')
    const originalPath = await downloadYtAudio(match.youtubeId, songDir(songId), (progress) =>
      broadcastProgress(songId, 'downloading', progress)
    )

    // Record the song before separation so `project.json` carries the Spotify
    // source. (`runSeparationJob` reads the source back from storage.)
    if (!songs.get(songId)) {
      songs.insert({
        id: songId,
        title,
        artist,
        durationSec: track.durationSec,
        contentHash: null,
        source: {
          type: 'spotify',
          spotifyId: track.id,
          isrc: track.isrc,
          youtubeId: match.youtubeId
        },
        features: emptyFeatures(),
        createdAt: new Date().toISOString(),
        separatedAt: null
      })
    }
    // Batch imports mirror the Spotify playlist locally — the row exists now.
    if (playlistId) playlists.addSongs(playlistId, [songId])

    await runSeparationJob(sidecar, songId, originalPath, title)
  } catch (err) {
    broadcast({ type: 'error', songId, message: (err as Error).message })
  }
}

/**
 * Import a directly-searched YouTube result: derive a stable id (dedup), then in
 * the background download the audio and hand off to the same separation pipeline
 * as a local upload. Returns immediately; progress streams over the
 * `SeparationEvent` channel keyed by the returned `songId`.
 */
async function startYoutubeImport(
  sidecar: SidecarManager,
  video: YtCandidate
): Promise<StartSeparationResult> {
  if (!video?.id) throw new Error('No video selected.')
  const songId = songIdFromYoutube(video.id)
  const existing = songs.get(songId)

  // Dedup: the same video is never re-downloaded or re-separated.
  if (existing?.separatedAt) {
    return { ok: true, songId, alreadyExists: true }
  }

  // Insert the library row NOW (before the background download) — like a local
  // upload — so the track shows in the library as "processing" the moment the
  // import starts, instead of popping in only after separation finishes.
  if (!existing) {
    const { title, artist } = parseTrackFromYouTube(video.title, video.channel)
    songs.insert({
      id: songId,
      title,
      artist,
      durationSec: video.durationSec,
      contentHash: null,
      source: { type: 'youtube', youtubeId: video.id, channel: video.channel },
      features: emptyFeatures(),
      createdAt: new Date().toISOString(),
      separatedAt: null
    })
  }

  void runYoutubeImportJob(sidecar, songId, video)
  return { ok: true, songId, alreadyExists: false }
}

async function runYoutubeImportJob(
  sidecar: SidecarManager,
  songId: string,
  video: YtCandidate
): Promise<void> {
  // Title was cleaned + the row inserted in startYoutubeImport; here we just
  // acquire the audio and hand off to the shared separation pipeline.
  const { title } = parseTrackFromYouTube(video.title, video.channel)
  try {
    await mkdir(songDir(songId), { recursive: true })

    broadcastProgress(songId, 'downloading', 0, 'Downloading…')
    const originalPath = await downloadYtAudio(video.id, songDir(songId), (progress) =>
      broadcastProgress(songId, 'downloading', progress)
    )

    await runSeparationJob(sidecar, songId, originalPath, title)
  } catch (err) {
    broadcast({ type: 'error', songId, message: (err as Error).message })
  }
}

/** Synced lyrics for a song: cached `lyrics.json`, else fetched from LRCLIB. */
async function getLyrics(songId: string): Promise<Lyrics | null> {
  try {
    return JSON.parse(await readFile(lyricsPath(songId), 'utf8')) as Lyrics
  } catch {
    // Not cached yet — fetch from the song's metadata.
  }
  const song = songs.get(songId)
  if (!song) return null
  const lyrics = await fetchLyrics({
    title: song.title,
    artist: song.artist,
    durationSec: song.durationSec
  })
  if (lyrics) {
    await writeFile(lyricsPath(songId), JSON.stringify(lyrics), 'utf8').catch(() => {})
  }
  return lyrics
}

const separationJobs = new Set<string>()

async function runSeparationJob(
  sidecar: SidecarManager,
  songId: string,
  inputPath: string,
  title: string
): Promise<void> {
  if (separationJobs.has(songId)) return
  separationJobs.add(songId)
  try {
    const config = await readSeparationSettings()
    if (config.provider === 'modal') {
      const { manifest, directory, stems } = await runModalSeparation(
        inputPath,
        songDir(songId),
        config.stems,
        (stage, value, message) => broadcastProgress(songId, stage, value, message)
      )
      const now = new Date().toISOString()
      const song = songs.get(songId)
      if (!song) throw new Error('Song was removed during processing.')
      const previous = await loadProject(songId)
      if (previous && !previous.project.separation) {
        await writeFile(
          join(songDir(songId), 'local-project.json'),
          JSON.stringify(previous.project, null, 2)
        )
      }
      const project: ProjectFile = {
        ...(previous?.project ??
          createProjectFile({
            songId,
            title,
            artist: song.artist,
            source: song.source,
            features: manifest.features,
            updatedAt: now
          })),
        mixer: defaultMixerState(),
        separation: {
          provider: 'modal',
          model: manifest.model,
          directory: `${directory}/stems`,
          stems,
          mixGain: manifest.mixGain
        },
        updatedAt: now
      }
      await writeFile(projectPath(songId) + '.tmp', JSON.stringify(project, null, 2))
      await rename(projectPath(songId) + '.tmp', projectPath(songId))
      projectCache.set(songId, project)
      songs.markSeparated(songId, project.features, manifest.durationSec, now)
      clearProgress(songId)
      broadcast({ type: 'done', songId })
      return
    }
    await sidecar.start()

    const done = await sidecar.runSeparation(
      {
        jobId: songId,
        inputPath,
        outputDir: songDir(songId),
        model: 'htdemucs_6s',
        device: 'auto',
        detectFeatures: true
      },
      (event) => {
        if (event.event === 'progress') {
          broadcastProgress(songId, event.stage, event.progress, event.message)
        } else if (event.event === 'stem') {
          broadcast({ type: 'stem', songId, kind: event.kind, path: event.path })
        }
      }
    )

    const now = new Date().toISOString()
    songs.markSeparated(songId, done.features, done.durationSec, now)

    const song = songs.get(songId)
    const project = createProjectFile({
      songId,
      title,
      source: song?.source ?? { type: 'local-upload', originalFilename: title },
      features: done.features,
      updatedAt: now
    })
    projectCache.set(songId, project)
    await writeFile(projectPath(songId), JSON.stringify(project, null, 2), 'utf8')

    clearProgress(songId)
    broadcast({ type: 'done', songId })
  } catch (err) {
    clearProgress(songId)
    broadcast({ type: 'error', songId, message: (err as Error).message })
  } finally {
    separationJobs.delete(songId)
  }
}

/**
 * Session cache of parsed projects, keyed by songId. The debounced studio save
 * fires every ~500 ms during mixing, and the file embeds the (large, immutable)
 * beat arrays — re-reading and re-parsing it per save is pure waste. Main is
 * the only writer, so the cache can't go stale.
 */
const projectCache = new Map<string, ProjectFile>()

function activeStemDirectory(project: ProjectFile): string {
  const directory = project.separation?.directory
  return directory && /^separations\/[a-f0-9]{64}\/stems$/.test(directory) ? directory : 'stems'
}

async function activePeaksPath(songId: string): Promise<string> {
  const project = projectCache.get(songId) ?? (await loadProject(songId))?.project
  const directory = project && activeStemDirectory(project)
  return directory && directory !== 'stems'
    ? join(songDir(songId), directory, '..', 'peaks.json')
    : peaksPath(songId)
}

async function loadProject(songId: string): Promise<LoadedProject | null> {
  try {
    const raw = await readFile(projectPath(songId), 'utf8')
    const project = JSON.parse(raw) as ProjectFile
    project.mixer = { ...defaultMixerState(), ...project.mixer }
    projectCache.set(songId, project)
    const stemsDirectory = activeStemDirectory(project)
    const expected =
      project.separation && stemsDirectory !== 'stems'
        ? project.separation.stems.filter(isStemKind)
        : LOCAL_STEM_KINDS
    const stems = STEM_KINDS.filter(
      (kind) =>
        expected.includes(kind) && existsSync(join(songDir(songId), stemsDirectory, `${kind}.flac`))
    )
    const hasLocalSeparation = LOCAL_STEM_KINDS.every((kind) => existsSync(stemPath(songId, kind)))
    return { project, stems, stemsDirectory, hasLocalSeparation }
  } catch {
    return null
  }
}

/** Merge the editable subset of a project back onto disk. No-op if missing. */
async function saveProject(songId: string, patch: ProjectPatch): Promise<void> {
  let project = projectCache.get(songId)
  if (!project) {
    try {
      project = JSON.parse(await readFile(projectPath(songId), 'utf8')) as ProjectFile
    } catch {
      return // project.json not written yet (e.g. separation still running)
    }
  }
  const next: ProjectFile = {
    ...project,
    ...(patch.mixer ? { mixer: patch.mixer } : {}),
    ...(patch.tempoKey ? { tempoKey: patch.tempoKey } : {}),
    ...(patch.loops ? { loops: patch.loops } : {}),
    ...(patch.beatGridOffsetSec !== undefined
      ? { beatGridOffsetSec: patch.beatGridOffsetSec }
      : {}),
    updatedAt: new Date().toISOString()
  }
  projectCache.set(songId, next)
  await writeFile(projectPath(songId), JSON.stringify(next, null, 2), 'utf8')
}

function broadcast(event: SeparationEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(IpcChannel.SeparationEvent, event)
  }
}

/**
 * Progress arrives much faster than it's useful (yt-dlp prints many lines per
 * second, and every forwarded event is an IPC serialize + a renderer render),
 * so per song+stage only whole-percent changes are forwarded. Terminal events
 * (`stem`/`done`/`error`) don't pass through here and are never dropped.
 */
const lastProgressPct = new Map<string, number>()

function broadcastProgress(
  songId: string,
  stage: ImportStage,
  progress: number,
  message?: string
): void {
  const key = `${songId}:${stage}`
  const pct = Math.floor(progress * 100)
  if (lastProgressPct.get(key) === pct && progress < 1) return
  lastProgressPct.set(key, pct)
  broadcast({ type: 'progress', songId, stage, progress, message })
}

function clearProgress(songId: string): void {
  for (const key of lastProgressPct.keys()) {
    if (key.startsWith(`${songId}:`)) lastProgressPct.delete(key)
  }
}
