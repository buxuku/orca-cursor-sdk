import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  CURSOR_SDK_MCP_ELICITATION_MODES,
  type CursorSdkMcpElicitationMode,
  type CursorSdkOptionsStatus
} from '../../shared/rpc-contract/accounts/cursor-sdk-accounts-params'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

/** Choices made in Settings; an absent field leaves the host's own environment variable in charge. */
export type SavedCursorSdkOptions = {
  userMcp?: boolean
  mcpElicitation?: CursorSdkMcpElicitationMode
}

function optionsPath(stateDirectory: string): string {
  return join(stateDirectory, 'cursor-sdk', 'options.json')
}

function savedOptionsFrom(value: unknown): SavedCursorSdkOptions {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const mode = CURSOR_SDK_MCP_ELICITATION_MODES.find((entry) => entry === record.mcpElicitation)
  return {
    ...(typeof record.userMcp === 'boolean' ? { userMcp: record.userMcp } : {}),
    ...(mode ? { mcpElicitation: mode } : {})
  }
}

/** An unreadable file reads as unset, so a damaged one never stops a chat from starting. */
export async function readCursorSdkOptions(stateDirectory: string): Promise<SavedCursorSdkOptions> {
  try {
    return savedOptionsFrom(JSON.parse(await readFile(optionsPath(stateDirectory), 'utf8')))
  } catch {
    return {}
  }
}

export async function saveCursorSdkOptions(
  stateDirectory: string,
  changes: SavedCursorSdkOptions
): Promise<void> {
  const path = optionsPath(stateDirectory)
  const next = { ...(await readCursorSdkOptions(stateDirectory)), ...changes }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFileDurable(durableWriteTempPath(path), path, JSON.stringify(next), 0o600)
}

/** The adapter's variables for the saved choices only. */
export function cursorSdkOptionsEnvironment(saved: SavedCursorSdkOptions): Record<string, string> {
  return {
    ...(saved.userMcp === undefined ? {} : { ORCA_CURSOR_SDK_USER_MCP: saved.userMcp ? '1' : '0' }),
    ...(saved.mcpElicitation ? { ORCA_CURSOR_SDK_MCP_ELICITATION: saved.mcpElicitation } : {})
  }
}

/** What a new chat launches with: the saved choice, else the host's variable, else the adapter's default. */
export function effectiveCursorSdkOptions(
  saved: SavedCursorSdkOptions,
  env: Readonly<Record<string, string | undefined>>
): CursorSdkOptionsStatus {
  const fromEnvironment = CURSOR_SDK_MCP_ELICITATION_MODES.find(
    (mode) => mode === env.ORCA_CURSOR_SDK_MCP_ELICITATION
  )
  return {
    userMcp: saved.userMcp ?? env.ORCA_CURSOR_SDK_USER_MCP === '1',
    mcpElicitation: saved.mcpElicitation ?? fromEnvironment ?? 'first'
  }
}
