import { isAbsolute } from 'node:path'
import { readFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'
import { structuredAgentCommandPlan } from '../../shared/agent-launch/startup/tui-agent-launch-command-override'

const ENTRY = /[/\\](?:Resources[/\\]cursor-sdk|integrations[/\\]cursor-sdk)[/\\]cursor-sdk\.mjs$/
const LAUNCHER = /[/\\]Resources[/\\]cursor-sdk[/\\]cursor-sdk$/

function legacyCommand(command: string): { envFile?: string } | null {
  const plan = structuredAgentCommandPlan(command, process.platform)
  if (!plan) {
    return null
  }
  if (LAUNCHER.test(plan.program) && plan.prefixArgs.length === 0) {
    return {}
  }
  const [entry] = plan.prefixArgs.slice(-1)
  if (!entry || !ENTRY.test(entry) || plan.prefixArgs.length > 2) {
    return null
  }
  if (plan.prefixArgs.length === 1) {
    return {}
  }
  const envFile = /^--env-file=(.+)$/.exec(plan.prefixArgs[0])?.[1]
  return envFile && isAbsolute(envFile) ? { envFile } : null
}

export function isLegacyCursorSdkCommand(command: string): boolean {
  return legacyCommand(command) !== null
}

export async function readLegacyCursorSdkEnvironment(
  command: string | undefined
): Promise<Record<string, string>> {
  const file = command && legacyCommand(command)?.envFile
  if (!file) {
    return {}
  }
  const contents = await readFile(file, 'utf8').catch(() => '')
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(parseEnv(contents))) {
    if (
      typeof value === 'string' &&
      (key === 'CURSOR_CONFIG_DIR' ||
        key === 'CURSOR_API_KEY' ||
        key.startsWith('ORCA_CURSOR_SDK_'))
    ) {
      env[key] = value
    }
  }
  return env
}
