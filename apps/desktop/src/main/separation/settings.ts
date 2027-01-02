import { app, safeStorage } from 'electron'
import { join } from 'node:path'
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { MODAL_DEFAULT_STEMS, validateModalStems } from '@timbrel/core'
import type { SaveSeparationSettingsInput, SeparationSettings } from '../../shared/ipc'

interface StoredSettings {
  provider: 'local' | 'modal'
  endpoint: string
  stems: SeparationSettings['stems']
  credentials?: string
}

export function validateEndpoint(value: string): string {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    !url.hostname.endsWith('.modal.run') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error('Use the HTTPS .modal.run URL printed by your Timbrel deployment.')
  }
  return url.origin
}

const settingsPath = (): string => join(app.getPath('userData'), 'separation-settings.json')

async function readStored(): Promise<StoredSettings> {
  try {
    const saved = JSON.parse(await readFile(settingsPath(), 'utf8')) as StoredSettings
    return {
      ...saved,
      provider: saved.provider === 'modal' ? 'modal' : 'local',
      stems: validateModalStems(saved.stems)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw new Error('Separation settings could not be read. Reconnect Modal in Instruments.')
    return { provider: 'local', endpoint: '', stems: [...MODAL_DEFAULT_STEMS] }
  }
}

export async function readSeparationSettings(): Promise<SeparationSettings> {
  const { credentials, ...settings } = await readStored()
  return { ...settings, connected: Boolean(credentials && settings.endpoint) }
}

export async function saveSeparationSettings(
  input: SaveSeparationSettingsInput
): Promise<SeparationSettings> {
  if (input.provider !== 'local' && input.provider !== 'modal')
    throw new Error('Unknown separation mode.')
  const previous = await readStored()
  const endpoint = input.endpoint.trim() ? validateEndpoint(input.endpoint.trim()) : ''
  const stems = validateModalStems(input.stems)
  // Credentials are scoped to their original endpoint. Changing a destination
  // never silently forwards the saved token to it.
  let credentials = endpoint === previous.endpoint ? previous.credentials : undefined
  if (input.proxyKey || input.proxySecret) {
    if (!input.proxyKey?.startsWith('wk-') || !input.proxySecret?.startsWith('ws-'))
      throw new Error('Enter a Modal proxy token (wk- / ws-), not an API token.')
    if (
      !safeStorage.isEncryptionAvailable() ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
    )
      throw new Error(
        'OS credential storage is unavailable. Unlock your keychain before connecting Modal.'
      )
    credentials = safeStorage
      .encryptString(
        JSON.stringify({ key: input.proxyKey.trim(), secret: input.proxySecret.trim() })
      )
      .toString('base64')
  }
  if (input.provider === 'modal' && (!endpoint || !credentials))
    throw new Error('Connect your Modal deployment before selecting cloud separation.')
  const next: StoredSettings = { provider: input.provider, endpoint, stems, credentials }
  await mkdir(app.getPath('userData'), { recursive: true })
  await writeFile(settingsPath() + '.tmp', JSON.stringify(next), { mode: 0o600 })
  await rename(settingsPath() + '.tmp', settingsPath())
  return { provider: next.provider, endpoint, stems, connected: Boolean(credentials && endpoint) }
}

export async function modalConnection(): Promise<{
  endpoint: string
  headers: Record<string, string>
}> {
  const stored = await readStored()
  if (!stored.credentials || !stored.endpoint)
    throw new Error('Connect Modal in Instruments first.')
  const endpoint = validateEndpoint(stored.endpoint)
  try {
    const { key, secret } = JSON.parse(
      safeStorage.decryptString(Buffer.from(stored.credentials, 'base64'))
    ) as { key: string; secret: string }
    return { endpoint, headers: { 'Modal-Key': key, 'Modal-Secret': secret } }
  } catch {
    throw new Error('Could not unlock the Modal token. Reconnect it in Instruments.')
  }
}
