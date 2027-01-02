import { useEffect, useRef, useState } from 'react'
import {
  MAX_MODAL_STEMS,
  MODAL_DEFAULT_STEMS,
  MODAL_STEM_KINDS,
  STEM_CATALOG,
  STEM_LABELS,
  isRefinedStem,
  stemMatches,
  stemsOverlap,
  type StemKind
} from '@timbrel/core'
import type { SeparationSettings } from '@shared/ipc'
import { useUiStore } from '../store/uiStore'
import { useStudioStore } from '../store/studioStore'

const groups = [...new Set(MODAL_STEM_KINDS.map((kind) => STEM_CATALOG[kind].group))]

export function SeparationButton({ songId }: { songId?: string }): React.JSX.Element {
  return (
    <button
      onClick={() => useUiStore.getState().openSeparation(songId)}
      className="rounded-full border border-border bg-surface px-3.5 py-2 text-sm font-medium text-muted hover:border-accent hover:text-text"
    >
      Instruments
    </button>
  )
}

function Panel(): React.JSX.Element {
  const songId = useUiStore((s) => s.separationSongId)
  const [settings, setSettings] = useState<SeparationSettings | null>(null)
  const [proxyKey, setProxyKey] = useState('')
  const [proxySecret, setProxySecret] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const currentProject = useStudioStore((s) => s.project)
  const hasLocalSeparation = useStudioStore((s) => s.hasLocalSeparation)
  const close = (): void => useUiStore.getState().closeSeparation()

  useEffect(() => {
    dialog.current?.showModal()
    void window.timbrel
      .getSeparationSettings()
      .then(setSettings)
      .catch((reason) => setError(String(reason)))
  }, [])

  useEffect(() => {
    if (!songId) return
    return window.timbrel.onSeparationEvent((event) => {
      if (event.songId !== songId) return
      if (event.type === 'progress') {
        setRunning(true)
        setMessage(event.message || event.stage)
      }
      if (event.type === 'error') {
        setRunning(false)
        setError(event.message)
      }
      if (event.type === 'done') {
        setRunning(false)
        setMessage('Your instruments are ready.')
      }
    })
  }, [songId])

  const toggle = (kind: StemKind): void => {
    if (!settings) return
    const next = settings.stems.includes(kind)
      ? settings.stems.filter((k) => k !== kind)
      : [...settings.stems.filter((k) => !stemsOverlap(k, kind)), kind]
    if (next.length > MAX_MODAL_STEMS) {
      setError(`Choose up to ${MAX_MODAL_STEMS} instruments per pass.`)
      return
    }
    setError('')
    setSettings({ ...settings, stems: next })
  }

  const save = async (): Promise<boolean> => {
    if (!settings) return false
    setError('')
    try {
      const saved = await window.timbrel.saveSeparationSettings({
        provider: settings.provider,
        endpoint: settings.endpoint,
        stems: settings.stems,
        proxyKey: proxyKey || undefined,
        proxySecret: proxySecret || undefined
      })
      setSettings(saved)
      setProxyKey('')
      setProxySecret('')
      return true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      return false
    }
  }

  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      if (!(await save())) return
      if (!songId) {
        setMessage('Saved. New imports will use this selection.')
        return
      }
      if (useStudioStore.getState().playing) await useStudioStore.getState().togglePlay()
      setRunning(true)
      setMessage('Preparing separation…')
      const result = await window.timbrel.reprocessSong(songId)
      if (!result.ok) {
        setRunning(false)
        setError(result.error)
      }
    } catch (reason) {
      setRunning(false)
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={close}
      className="fixed inset-0 m-auto max-h-[88vh] w-[650px] max-w-[95vw] overflow-hidden rounded-3xl border border-border bg-surface p-0 text-text shadow-[var(--shadow-dock)] backdrop:bg-black/25"
    >
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <div>
          <h2 className="text-lg font-semibold">Choose your instruments</h2>
          <p className="mt-1 text-xs text-muted">
            {songId
              ? 'Separate this song with a new instrument selection.'
              : 'Choose how Timbrel separates new imports.'}
          </p>
        </div>
        <button
          onClick={close}
          aria-label="Close instruments"
          className="rounded-full px-3 py-2 text-muted hover:bg-surface-2"
        >
          ✕
        </button>
      </div>
      <div className="max-h-[62vh] overflow-y-auto px-6 py-4">
        {settings && (
          <>
            <div className="mb-4 flex gap-2" role="group" aria-label="Separation location">
              {(['local', 'modal'] as const).map((provider) => (
                <button
                  key={provider}
                  disabled={busy || running}
                  aria-pressed={settings.provider === provider}
                  onClick={() => setSettings({ ...settings, provider })}
                  className={`flex-1 rounded-xl border px-4 py-3 text-left text-sm ${settings.provider === provider ? 'border-accent bg-wash-powder' : 'border-border'}`}
                >
                  <strong className="block">
                    {provider === 'local' ? 'On this Mac' : 'Modal GPU'}
                  </strong>
                  <span className="mt-1 block text-xs text-muted">
                    {provider === 'local'
                      ? 'Six stems · works offline'
                      : 'Acoustic, electric + more'}
                  </span>
                </button>
              ))}
            </div>
            {settings.provider === 'modal' && (
              <>
                <p className="mb-4 text-xs leading-relaxed text-muted">
                  Your original audio is uploaded to your private Modal service. Stems are saved in
                  your library for offline playback. The GPU runs only for a job. Keep a $30 usage
                  limit and a $0 spend limit in Modal to stay within free credits.
                </p>
                <details
                  className="mb-4 rounded-xl border border-border p-3"
                  open={!settings.connected}
                >
                  <summary className="cursor-pointer text-sm font-medium">
                    {settings.connected
                      ? 'Modal connected · connection settings'
                      : 'Connect your Modal deployment'}
                  </summary>
                  <div className="mt-3 space-y-3">
                    <label className="block text-xs text-muted">
                      Endpoint URL
                      <input
                        value={settings.endpoint}
                        onChange={(e) => setSettings({ ...settings, endpoint: e.target.value })}
                        placeholder="https://workspace--timbrel-separation-api.modal.run"
                        className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-text"
                      />
                    </label>
                    <label className="block text-xs text-muted">
                      Proxy token ID
                      <input
                        autoComplete="off"
                        value={proxyKey}
                        onChange={(e) => setProxyKey(e.target.value)}
                        placeholder={
                          settings.connected ? 'Saved securely — leave blank to keep' : 'wk-…'
                        }
                        className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-text"
                      />
                    </label>
                    <label className="block text-xs text-muted">
                      Proxy token secret
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={proxySecret}
                        onChange={(e) => setProxySecret(e.target.value)}
                        placeholder={
                          settings.connected ? 'Saved securely — leave blank to keep' : 'ws-…'
                        }
                        className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-text"
                      />
                    </label>
                    <button
                      disabled={busy || running}
                      onClick={async () => {
                        setBusy(true)
                        try {
                          if (await save()) {
                            const result = await window.timbrel.checkSeparationConnection()
                            if (result.ok) setMessage(result.message)
                            else setError(result.message)
                          }
                        } catch (reason) {
                          setError(reason instanceof Error ? reason.message : String(reason))
                        } finally {
                          setBusy(false)
                        }
                      }}
                      className="rounded-full border border-border px-3 py-2 text-xs font-medium disabled:opacity-40"
                    >
                      Save and test connection
                    </button>
                  </div>
                </details>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <input
                    aria-label="Search instruments"
                    placeholder={`Search ${MODAL_STEM_KINDS.length} instruments…`}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm"
                  />
                  <button
                    disabled={running}
                    onClick={() => setSettings({ ...settings, stems: [...MODAL_DEFAULT_STEMS] })}
                    className="text-xs font-medium text-accent"
                  >
                    Guitar preset
                  </button>
                </div>
                <p className="mb-4 text-xs text-muted">
                  {settings.stems.length}/{MAX_MODAL_STEMS} selected. Choosing a group replaces its
                  selected sub-instruments. “Other” keeps the remaining audio in your mix.
                </p>
                {groups.map((group) => {
                  const kinds = MODAL_STEM_KINDS.filter(
                    (kind) => STEM_CATALOG[kind].group === group && stemMatches(kind, query)
                  )
                  if (kinds.length === 0) return null
                  return (
                    <fieldset key={group} disabled={busy || running} className="mb-4">
                      <legend className="mb-2 text-xs font-semibold text-muted">{group}</legend>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {kinds.map((kind) => (
                          <label
                            key={kind}
                            title={
                              isRefinedStem(kind) ? 'Split by a second specialist model' : undefined
                            }
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs ${settings.stems.includes(kind) ? 'border-accent bg-wash-powder' : 'border-border'}`}
                          >
                            <input
                              type="checkbox"
                              checked={settings.stems.includes(kind)}
                              onChange={() => toggle(kind)}
                              className="accent-charcoal"
                            />
                            {STEM_LABELS[kind]}
                            {STEM_CATALOG[kind].beta && (
                              <span className="rounded bg-wash-solar px-1 text-[9px] font-semibold uppercase tracking-wide text-muted">
                                Beta
                              </span>
                            )}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )
                })}
                <p className="text-xs leading-relaxed text-muted">
                  Up to 10 minutes and 100 MB per song. Separation quality varies by instrument.
                  Your original six-stem version is kept when you reprocess an existing song.
                </p>
              </>
            )}
            {settings.provider === 'local' && (
              <p className="text-sm leading-relaxed text-muted">
                Vocals, drums, bass, guitar, piano and other. Choose Modal GPU above for separate
                acoustic and electric guitar or additional instruments.
              </p>
            )}
          </>
        )}
        {message && (
          <p role="status" className="mt-4 rounded-xl bg-surface-2 p-3 text-sm">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-wash-vocals p-3 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4">
        {songId && currentProject?.separation && hasLocalSeparation && (
          <button
            disabled={busy || running}
            onClick={async () => {
              setBusy(true)
              try {
                await window.timbrel.restoreLocalSeparation(songId)
                await useStudioStore.getState().load(songId)
                close()
              } catch (reason) {
                setError(String(reason))
              } finally {
                setBusy(false)
              }
            }}
            className="mr-auto text-xs text-muted disabled:opacity-40"
          >
            Restore six stems
          </button>
        )}
        <button onClick={close} className="rounded-full border border-border px-4 py-2 text-sm">
          {running ? 'Keep working' : 'Close'}
        </button>
        <button
          disabled={
            !settings || busy || running || (Boolean(songId) && settings.provider !== 'modal')
          }
          onClick={() => void run()}
          className="rounded-full bg-charcoal px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {running ? 'Separating…' : songId ? 'Separate on Modal' : 'Save selection'}
        </button>
      </div>
    </dialog>
  )
}

export function SeparationPanel(): React.JSX.Element | null {
  const open = useUiStore((s) => s.separationOpen)
  return open ? <Panel /> : null
}
