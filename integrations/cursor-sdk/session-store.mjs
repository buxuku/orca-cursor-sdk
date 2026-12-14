import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { RequestError } from '@agentclientprotocol/sdk/unstable'
import { JsonlLocalAgentStore } from '@cursor/sdk'

const sessionPattern = /^orca-sdk-(agent-[a-z0-9-]+)$/
const stateRoot =
  process.env.ORCA_CURSOR_SDK_STATE_DIR ||
  join(process.env.CURSOR_CONFIG_DIR || join(homedir(), '.cursor'), 'orca-sdk-sessions')

function storagePath(sessionId) {
  if (!sessionPattern.test(sessionId)) {
    throw RequestError.sessionNotFound(sessionId)
  }
  return join(stateRoot, sessionId)
}

export async function workspace(cwd) {
  if (!isAbsolute(cwd)) {
    throw RequestError.invalidParams(undefined, 'Expected an absolute workspace path')
  }
  return realpath(cwd)
}

export function agentStore(sessionId) {
  return new JsonlLocalAgentStore(join(storagePath(sessionId), 'sdk'))
}

export async function saveSession(sessionId, record) {
  const path = storagePath(sessionId)
  await mkdir(path, { recursive: true, mode: 0o700 })
  const temp = join(path, `session-${randomUUID()}.tmp`)
  try {
    await writeFile(temp, JSON.stringify(record), { mode: 0o600 })
    await rename(temp, join(path, 'session.json'))
  } finally {
    await rm(temp, { force: true })
  }
}

export async function loadSession(sessionId, cwd, account) {
  let record
  try {
    record = JSON.parse(await readFile(join(storagePath(sessionId), 'session.json'), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw RequestError.sessionNotFound(sessionId)
    }
    throw error
  }
  // Older checkpoints have only a credential digest. Orca binds them to the chat after authentication.
  const migrate = account.startsWith('orca:') && /^[a-f0-9]{64}$/.test(record.account)
  if (
    record.cwd !== cwd ||
    sdkSessionId(record.agentId) !== sessionId ||
    (record.account !== account && !migrate)
  ) {
    throw RequestError.sessionNotFound(sessionId)
  }
  return record
}

export function sdkSessionId(agentId) {
  const sessionId = `orca-sdk-${agentId}`
  storagePath(sessionId)
  return sessionId
}

export function accountScope(identity, teamId, orcaSessionId) {
  const scope = orcaSessionId ? ['orca-session', orcaSessionId] : identity
  const digest = createHash('sha256')
    .update(JSON.stringify([scope, teamId]))
    .digest('hex')
  return orcaSessionId ? `orca:${digest}` : digest
}
