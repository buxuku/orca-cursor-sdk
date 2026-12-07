import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import {
  agentSessionProviderHandleChainHead,
  type AgentSessionProviderHandleChain
} from '../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import { AcpLaunchGate } from '../acp/launch/acp-launch-gate'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { CURSOR_LAUNCH_SPEC } from '../cursor/cursor-acp-launch-spec'
import { readCursorSdkApiKey } from './cursor-sdk-api-key-store'
import { cursorSdkOptionsEnvironment, readCursorSdkOptions } from './cursor-sdk-options-store'
import { readLegacyCursorSdkEnvironment } from './cursor-sdk-legacy-command'

export async function bundledCursorSdkCommand() {
  const app = getAppEnvironment()
  if (app.isPackaged()) {
    if (process.platform !== 'darwin') {
      return null
    }
    const command = join(process.resourcesPath, 'cursor-sdk', 'cursor-sdk')
    try {
      await access(command, constants.X_OK)
      return { command, prefixArgs: [] }
    } catch {
      return null
    }
  }
  const folder = join(app.getAppPath(), 'integrations', 'cursor-sdk')
  const entry = join(folder, 'cursor-sdk.mjs')
  try {
    await Promise.all([access(entry), access(join(folder, 'node_modules', '@cursor', 'sdk'))])
    return { command: process.execPath, prefixArgs: [entry] }
  } catch {
    return null
  }
}

const sdkDialect: AcpLaunchSpec['dialect'] = {
  ...CURSOR_LAUNCH_SPEC.dialect,
  chatEffortIds: undefined,
  chatModelIds: undefined,
  unlistedChatModel: undefined,
  interactionModes: { default: 'agent', plan: 'plan' },
  // Preserve the checkpoint when its API key or state directory needs restoring.
  reopenRefusedKeepSession: () => true
}

const sdkEnvironment: NonNullable<AcpLaunchSpec['launchEnvironment']> = async ({
  env,
  stateDirectory
}) => {
  const apiKey = await readCursorSdkApiKey(stateDirectory)
  return {
    ...(apiKey || env.CURSOR_API_KEY ? { CURSOR_API_KEY: apiKey || env.CURSOR_API_KEY } : {}),
    ...cursorSdkOptionsEnvironment(await readCursorSdkOptions(stateDirectory)),
    ELECTRON_RUN_AS_NODE: '1',
    ORCA_CURSOR_SDK_REQUIRE_API_KEY: '1'
  }
}

export const cursorSdkLaunchGate = new AcpLaunchGate('Cursor SDK')

export const CURSOR_SDK_LAUNCH_SPEC: AcpLaunchSpec = {
  ...CURSOR_LAUNCH_SPEC,
  agent: 'cursor-sdk',
  command: 'orca-cursor-sdk',
  bundledCommand: bundledCursorSdkCommand,
  ignoreAgentCommandSetting: true,
  launchGate: cursorSdkLaunchGate,
  launchEnvironment: sdkEnvironment,
  args: () => ['acp'],
  dialect: sdkDialect,
  loginCommand: [],
  installDirectories: () => [],
  minimumVersions: undefined,
  compaction: true,
  sessionHistory: {
    ...CURSOR_LAUNCH_SPEC.sessionHistory,
    rowAgents: []
  }
}

/** Old journal items and their provider handles keep their original identity. */
export function legacyCursorSdkLaunchSpec(
  spec: AcpLaunchSpec,
  chain: AgentSessionProviderHandleChain
): AcpLaunchSpec {
  const handle = agentSessionProviderHandleChainHead(chain)?.handle
  if (
    spec.agent !== 'cursor' ||
    handle?.transport !== 'acp' ||
    handle.agent !== 'cursor' ||
    !/^orca-sdk-agent-[a-z0-9-]+$/.test(handle.nativeId)
  ) {
    return spec
  }
  return {
    ...CURSOR_SDK_LAUNCH_SPEC,
    agent: 'cursor',
    launchEnvironment: async (input) => {
      const saved = await readLegacyCursorSdkEnvironment(
        input.settings?.agentCmdOverrides?.['cursor-sdk']
      )
      const environment = { ...saved, ...input.env }
      const apiKey = environment.CURSOR_API_KEY || (await readCursorSdkApiKey(input.stateDirectory))
      return {
        ...environment,
        ...(apiKey ? { CURSOR_API_KEY: apiKey } : {}),
        ELECTRON_RUN_AS_NODE: '1',
        ORCA_CURSOR_SDK_REQUIRE_API_KEY: '0'
      }
    }
  }
}
