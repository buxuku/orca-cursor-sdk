import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const root = await mkdtemp(join(tmpdir(), 'orca-sdk-sessions-'))
process.env.ORCA_CURSOR_SDK_STATE_DIR = root
const { accountScope, loadSession, saveSession } = await import('../session-store.mjs')
test.after(() => rm(root, { recursive: true, force: true }))

const sessionId = 'orca-sdk-agent-demo'
const cwd = join(root, 'workspace')
const record = {
  cwd,
  agentId: 'agent-demo',
  selection: { model: 'model-a', parameters: { fast: 'false' }, mode: 'plan' },
  account: '7bc40822df7bb417b1768a4fe183799d5561deb26ed86e92eb0d0c44305600dd',
  created: true
}

test('loading a legacy checkpoint for migration leaves it unchanged until authentication', async () => {
  await saveSession(sessionId, record)
  const rotated = accountScope(['api-key', 'replacement'], 7, 'chat-a')
  assert.deepEqual(await loadSession(sessionId, cwd, rotated), record)
  assert.deepEqual(await loadSession(sessionId, cwd, record.account), record)
  await assert.rejects(loadSession(sessionId, cwd, accountScope(['api-key', 'other'], 7)), {
    code: -32002
  })
})

test('a rotated key reopens the same checkpoint only for its Orca chat, workspace and team', async () => {
  const saved = { ...record, account: accountScope(['api-key', 'first'], 7, 'chat-a') }
  await saveSession(sessionId, saved)
  const rotated = accountScope(['api-key', 'second'], 7, 'chat-a')
  assert.deepEqual(await loadSession(sessionId, cwd, rotated), saved)
  const otherChat = accountScope(['api-key', 'first'], 7, 'chat-b')
  const otherTeam = accountScope(['api-key', 'first'], 8, 'chat-a')
  await assert.rejects(loadSession(sessionId, join(root, 'elsewhere'), rotated), { code: -32002 })
  await assert.rejects(loadSession(sessionId, cwd, otherChat), { code: -32002 })
  await assert.rejects(loadSession(sessionId, cwd, otherTeam), { code: -32002 })
})
