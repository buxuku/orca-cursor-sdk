import { mkdir, readFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

function keyPath(stateDirectory: string): string {
  return join(stateDirectory, 'cursor-sdk', 'api-key.enc')
}

export async function readCursorSdkApiKey(stateDirectory: string): Promise<string | null> {
  const sealed = await readFile(keyPath(stateDirectory), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') {
      return null
    }
    throw error
  })
  if (sealed === null) {
    return null
  }
  try {
    return getSecretStore().decryptString(Buffer.from(sealed, 'base64')).trim() || null
  } catch {
    throw new Error('Could not read the saved Cursor SDK API key. Replace or clear it in Accounts.')
  }
}

export async function saveCursorSdkApiKey(stateDirectory: string, apiKey: string): Promise<void> {
  const store = getSecretStore()
  if (!store.isEncryptionAvailable() || store.describeProtectionGap() !== null) {
    throw new Error(
      'This host cannot encrypt saved API keys. Set CURSOR_API_KEY for Cursor SDK on this host.'
    )
  }
  const path = keyPath(stateDirectory)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFileDurable(
    durableWriteTempPath(path),
    path,
    store.encryptString(apiKey).toString('base64'),
    0o600
  )
}

export function clearCursorSdkApiKey(stateDirectory: string): Promise<void> {
  return rm(keyPath(stateDirectory), { force: true })
}
