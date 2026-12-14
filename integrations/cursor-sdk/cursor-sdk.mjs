import { Console } from 'node:console'
import { Readable, Writable } from 'node:stream'

const args = process.argv.slice(2)
if (args.includes('--version')) {
  // Orca expects a Cursor CLI compatibility version in the first field.
  process.stdout.write('2026.10.21 orca-cursor-sdk/0.1.0\n')
} else if (args.includes('verify-api-key')) {
  const apiKey = process.env.CURSOR_API_KEY?.trim()
  delete process.env.CURSOR_API_KEY
  const { Cursor, AuthenticationError } = await import('@cursor/sdk')
  try {
    const models = apiKey ? await Cursor.models.list({ apiKey }) : []
    process.stdout.write(models.length > 0 ? 'verified' : 'no-models')
  } catch (error) {
    process.stdout.write(error instanceof AuthenticationError ? 'invalid-key' : 'unavailable')
  }
} else if (args.includes('acp')) {
  const { ndJsonStream } = await import('@agentclientprotocol/sdk/unstable')
  const wire = ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))
  globalThis.console = new Console(process.stderr)
  const envKey = process.env.CURSOR_API_KEY?.trim()
  delete process.env.CURSOR_API_KEY
  const { createCursorAgent } = await import('./agent.mjs')
  const { accountScope } = await import('./session-store.mjs')
  const { FileCredentialStore } = await import('@cursor/sdk')
  const requiresKey = process.env.ORCA_CURSOR_SDK_REQUIRE_API_KEY === '1'
  const credentials = envKey || requiresKey ? undefined : await new FileCredentialStore().load()
  const team = Number(process.env.ORCA_CURSOR_SDK_TEAM_ID)
  const access = {
    apiKey: envKey || credentials?.apiKey,
    ...(Number.isSafeInteger(team) && team > 0 ? { teamId: team } : {})
  }
  const identity = credentials?.email
    ? ['sdk-login', credentials.backendUrl, credentials.email]
    : ['api-key', access.apiKey]
  const orcaSessionId = requiresKey ? process.env.ORCA_AGENT_SESSION_ID : undefined
  const account = accountScope(identity, access.teamId, orcaSessionId)
  await createCursorAgent(access, account, { requiresKey }).connect(wire)
} else if (args.includes('login') || args.includes('status') || args.includes('logout')) {
  const { Cursor } = await import('@cursor/sdk')
  if (args.includes('login')) {
    await Cursor.auth.login()
    console.log('Cursor SDK login completed')
  } else if (args.includes('logout')) {
    await Cursor.auth.logout()
  } else {
    const status = await Cursor.auth.status()
    console.log(
      status.status === 'logged-in' ? 'Cursor SDK login available' : 'Cursor SDK login required'
    )
  }
} else {
  console.error('Usage: node cursor-sdk.mjs acp|login|status|logout')
  process.exitCode = 2
}
