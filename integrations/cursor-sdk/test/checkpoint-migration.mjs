import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { JsonlLocalAgentStore } from '@cursor/sdk'

const root = await mkdtemp(join(tmpdir(), 'orca-sdk-migration-'))
process.env.ORCA_CURSOR_SDK_STATE_DIR = root
const { agentStore } = await import('../session-store.mjs')
test.after(() => rm(root, { recursive: true, force: true }))

test('an interrupted import can retry and reopening preserves newer checkpoints', async () => {
  const agentId = 'agent-12345678-1234-4000-8000-abcdefabcdef'
  const id = `orca-sdk-${agentId}`
  const path = join(root, id, 'sdk')
  const legacy = new JsonlLocalAgentStore(path)
  const blobId = 'a'.repeat(64)
  const ref = { agentId, blobId }
  const agent = {
    agentId,
    cwd: root,
    status: 'idle',
    createdAt: 1000,
    updatedAt: 2000,
    latestCheckpoint: { schemaVersion: 1, rootBlobId: blobId }
  }
  await legacy.agents.create({ agent })
  await legacy.checkpoints.create({ ...ref, data: Buffer.from('original') })
  const runId = 'run-12345678-1234-4000-8000-abcdefabcdef'
  await legacy.runs.create({
    run: { runId, agentId, turnNumber: 1, status: 'finished', createdAt: 1000, updatedAt: 2000 }
  })
  await legacy.runEvents.append({ runId, eventType: 'step', payload: { index: 1 } })
  const file = join(path, 'checkpoints.ndjson')
  const original = await readFile(file)
  await writeFile(file, '')
  await assert.rejects(async () => agentStore(id, root, true), /missing.*checkpoint/i)
  await writeFile(file, original)
  const store = await agentStore(id, root, true)
  try {
    assert.equal((await store.agents.get({ agentId })).latestCheckpoint.rootBlobId, blobId)
    assert.equal((await store.runs.get({ agentId, runId })).turnNumber, 1)
    assert.deepEqual((await store.runEvents.list({ runId })).items[0].payload, { index: 1 })
    assert.equal(Buffer.from(await store.checkpoints.get(ref)).toString(), 'original')
    await store.checkpoints.update({ ...ref, data: Buffer.from('updated') })
  } finally {
    await store.dispose()
  }
  const reopened = await agentStore(id, root, true)
  try {
    assert.equal(Buffer.from(await reopened.checkpoints.get(ref)).toString(), 'updated')
    assert.deepEqual(await readFile(file), original)
  } finally {
    await reopened.dispose()
  }
})
