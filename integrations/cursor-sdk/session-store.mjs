import { createHash, randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { mkdir, mkdtemp, open, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { RequestError } from '@agentclientprotocol/sdk/unstable'
import { JSONL_LOCAL_AGENT_STORE_FILES, JsonlLocalAgentStore } from '@cursor/sdk'
import { SqliteLocalAgentStore } from '@cursor/sdk/sqlite'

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

async function* legacyRows(path) {
  let file
  try {
    file = await open(path)
  } catch (error) {
    if (error.code === 'ENOENT') {
      return
    }
    throw error
  }
  try {
    for await (const line of file.readLines()) {
      if (!line.trim()) {
        continue
      }
      let row
      try {
        row = JSON.parse(line)
      } catch {
        throw new Error('Cannot import a damaged Cursor SDK session record')
      }
      yield row
    }
  } finally {
    await file.close()
  }
}

async function importSession(store, source, agent) {
  const { agentId, latestCheckpoint } = agent
  const files = JSONL_LOCAL_AGENT_STORE_FILES
  await store.agents.create({ agent })
  const release = store.retainAgent(agentId)
  try {
    for await (const row of legacyRows(join(source, files.checkpoints))) {
      if (row.agentId !== agentId) {
        throw new Error('Unexpected Cursor SDK checkpoint owner')
      }
      await store.checkpoints.create({
        agentId,
        blobId: row.blobId,
        data: Buffer.from(row.dataBase64, 'base64')
      })
    }
    if (latestCheckpoint) {
      const root = await store.checkpoints.get({ agentId, blobId: latestCheckpoint.rootBlobId })
      if (!root) {
        throw new Error('Missing Cursor SDK root checkpoint')
      }
    }
    for await (const run of legacyRows(join(source, files.runs))) {
      if (run.agentId !== agentId) {
        throw new Error('Unexpected Cursor SDK run owner')
      }
      await store.runs.create({ run })
    }
    for await (const event of legacyRows(join(source, files.runEvents))) {
      await store.runEvents.append(event)
    }
  } finally {
    await release()
  }
}

export async function agentStore(sessionId, cwd, created = false) {
  const directory = storagePath(sessionId)
  const source = join(directory, 'sdk')
  const target = join(directory, 'sdk-sqlite')
  const openStore = (stateRoot) => SqliteLocalAgentStore.open({ workspaceRef: cwd, stateRoot })
  if (statSync(target, { throwIfNoEntry: false })) {
    return openStore(target)
  }

  const agentId = sessionId.slice('orca-sdk-'.length)
  const legacy = new JsonlLocalAgentStore(source)
  const agent = await legacy.agents.get({ agentId })
  if ((created && !agent) || (agent && agent.cwd !== cwd)) {
    throw RequestError.sessionNotFound(sessionId)
  }
  if (!agent) {
    return openStore(target)
  }

  // Publish only a complete database. Concurrent openers can safely use the winner's copy.
  const staging = await mkdtemp(join(directory, '.sdk-import-'))
  try {
    const store = await openStore(staging)
    try {
      await importSession(store, source, agent)
    } finally {
      await store.dispose()
    }
    try {
      await rename(staging, target)
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) {
        throw error
      }
    }
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
  return openStore(target)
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
