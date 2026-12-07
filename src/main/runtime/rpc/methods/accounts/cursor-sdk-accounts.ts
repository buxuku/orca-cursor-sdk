import { homedir } from 'node:os'
import { defineMethod, notShared } from '../../core'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import {
  CursorSdkApiKeyParams,
  CursorSdkOptionsParams,
  type CursorSdkApiKeyStatus,
  type CursorSdkOptionsStatus
} from '../../../../../shared/rpc-contract/accounts/cursor-sdk-accounts-params'
import { resolveHostStructuredAgentLaunchEnvironment } from '../../../agent-session/launch/structured-agent-launch-support'
import { stopStructuredAgentChats } from '../../../agent-session/lifecycle/structured-agent-chat-stop'
import {
  bundledCursorSdkCommand,
  cursorSdkLaunchGate
} from '../../../../cursor-sdk/cursor-sdk-acp-launch-spec'
import {
  readCursorSdkApiKey,
  saveCursorSdkApiKey,
  clearCursorSdkApiKey
} from '../../../../cursor-sdk/cursor-sdk-api-key-store'
import {
  effectiveCursorSdkOptions,
  readCursorSdkOptions,
  saveCursorSdkOptions
} from '../../../../cursor-sdk/cursor-sdk-options-store'
import { runAgentModelCatalogListing } from '../../../../native-chat/agent-model-catalog/agent-model-catalog-probe-runner'
import { agentModelCatalogStore } from '../../../../native-chat/agent-model-catalog/agent-model-catalog-store'
import { getProfileUserDataPath } from '../../../../orca-profiles/profile-storage-paths'

const launchEnvironment = (runtime: OrcaRuntimeService) =>
  resolveHostStructuredAgentLaunchEnvironment('cursor-sdk', runtime.requireStore().getSettings())

async function status(
  runtime: OrcaRuntimeService,
  stateDirectory: string
): Promise<CursorSdkApiKeyStatus> {
  const available = (await bundledCursorSdkCommand()) !== null
  const saved = await readCursorSdkApiKey(stateDirectory).then(
    (key) => (key ? ('saved' as const) : null),
    () => 'unreadable' as const
  )
  const source =
    saved ?? ((await launchEnvironment(runtime)).CURSOR_API_KEY?.trim() ? 'environment' : 'missing')
  return { available, source }
}

async function optionsStatus(
  runtime: OrcaRuntimeService,
  stateDirectory: string
): Promise<CursorSdkOptionsStatus> {
  return effectiveCursorSdkOptions(
    await readCursorSdkOptions(stateDirectory),
    await launchEnvironment(runtime)
  )
}

async function verifyKey(apiKey: string, runtime: OrcaRuntimeService): Promise<void> {
  const bundled = await bundledCursorSdkCommand()
  if (!bundled) {
    throw new Error('Install an Orca build with Cursor SDK on this host.')
  }
  const env = await launchEnvironment(runtime)
  const result = await runAgentModelCatalogListing(
    {
      command: bundled.command,
      args: [...bundled.prefixArgs, 'verify-api-key'],
      cwd: env.HOME ?? env.USERPROFILE ?? homedir(),
      env: { ...env, CURSOR_API_KEY: apiKey, ELECTRON_RUN_AS_NODE: '1' }
    },
    { site: 'cursor-sdk-verify-api-key' }
  ).catch(() => 'unavailable')
  if (result.trim() === 'verified') {
    return
  }
  if (result.trim() === 'invalid-key') {
    throw new Error('Cursor rejected this API key.')
  }
  if (result.trim() === 'no-models') {
    throw new Error('Cursor returned no models for this API key.')
  }
  throw new Error('Could not verify this API key with Cursor. Try again.')
}

export const CURSOR_SDK_ACCOUNT_METHODS = [
  defineMethod({
    name: 'accounts.cursorSdkApiKey',
    ...notShared('accounts-admin'),
    params: CursorSdkApiKeyParams,
    handler: async (params, { runtime }) => {
      const stateDirectory = getProfileUserDataPath()
      if (params.action === 'save') {
        await verifyKey(params.apiKey, runtime)
      }
      if (params.action !== 'status') {
        await cursorSdkLaunchGate.run(
          () => stopStructuredAgentChats('cursor-sdk', 'Cursor SDK'),
          async () => {
            await (params.action === 'save'
              ? saveCursorSdkApiKey(stateDirectory, params.apiKey)
              : clearCursorSdkApiKey(stateDirectory))
            agentModelCatalogStore.expireAgent('cursor-sdk')
          }
        )
      }
      return status(runtime, stateDirectory)
    }
  }),
  defineMethod({
    name: 'accounts.cursorSdkOptions',
    ...notShared('accounts-admin'),
    params: CursorSdkOptionsParams,
    handler: async (params, { runtime }) => {
      const stateDirectory = getProfileUserDataPath()
      if (params.action === 'save') {
        const { userMcp, mcpElicitation } = params
        await saveCursorSdkOptions(stateDirectory, {
          ...(userMcp === undefined ? {} : { userMcp }),
          ...(mcpElicitation === undefined ? {} : { mcpElicitation })
        })
      }
      return optionsStatus(runtime, stateDirectory)
    }
  })
] as const
