import { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type {
  CursorSdkMcpElicitationMode,
  CursorSdkOptionsStatus
} from '../../../../../../shared/rpc-contract/accounts/cursor-sdk-accounts-params'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  SettingsRow,
  SettingsSegmentedControl,
  SettingsSwitchRow
} from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { getAccountsCursorSdkSearchEntries } from '../accounts-cursor-sdk-search'
import type { UsageCredentialHost } from '../usage/usage-credential-host'

type Action =
  | { action: 'status' }
  | { action: 'save'; userMcp?: boolean; mcpElicitation?: CursorSdkMcpElicitationMode }

function callOptions(owner: RuntimeClientTarget, params: Action) {
  return callRuntimeRpc<CursorSdkOptionsStatus>(owner, 'accounts.cursorSdkOptions', params, {
    timeoutMs: 45_000,
    background: params.action === 'status'
  })
}

export function CursorSdkOptionsSettings({
  host
}: {
  host: UsageCredentialHost
}): React.JSX.Element | null {
  const t = useTranslate()
  const [options, setOptions] = useState<CursorSdkOptionsStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const environmentId = host.owner.kind === 'environment' ? host.owner.environmentId : undefined
  const [userMcpEntry, promptsEntry] = getAccountsCursorSdkSearchEntries().slice(1)

  useEffect(() => {
    let current = true
    const owner = environmentId
      ? { kind: 'environment' as const, environmentId }
      : { kind: 'local' as const }
    void callOptions(owner, { action: 'status' }).then(
      (next) => {
        if (current) {
          setOptions(next)
        }
      },
      () => {
        if (current) {
          setError(
            t(
              'accounts.cursorSdk.optionsFailed',
              'Could not read Cursor SDK options. Check the host connection and Orca version.'
            )
          )
        }
      }
    )
    return () => {
      current = false
    }
  }, [environmentId, t])

  const save = (changes: Omit<Extract<Action, { action: 'save' }>, 'action'>): void => {
    setBusy(true)
    setError('')
    void callOptions(host.owner, { action: 'save', ...changes })
      .then(setOptions)
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error
            ? cause.message
            : t('accounts.cursorSdk.optionsSaveFailed', 'Could not save this setting.')
        )
      })
      .finally(() => setBusy(false))
  }

  if (!options) {
    return error ? (
      <p role="alert" className="py-3 text-settings-detail text-destructive">
        {error}
      </p>
    ) : null
  }

  return (
    <>
      <SearchableSetting {...userMcpEntry} id={userMcpEntry.targetSectionId}>
        <SettingsSwitchRow
          label={userMcpEntry.title}
          description={t(
            'accounts.cursorSdk.userMcp.description',
            'Also load every server in ~/.cursor/mcp.json, which Orca cannot limit to a workspace or a bot. Servers from Settings → MCP always load. Applies to chats started afterwards.'
          )}
          checked={options.userMcp}
          disabled={busy}
          onChange={() => save({ userMcp: !options.userMcp })}
        />
      </SearchableSetting>
      <SearchableSetting {...promptsEntry} id={promptsEntry.targetSectionId}>
        <SettingsRow
          label={promptsEntry.title}
          description={t(
            'accounts.cursorSdk.mcpPrompts.description',
            'Offering prompts reconnects every MCP server on that turn, which adds about 7 seconds. Applies to chats started afterwards.'
          )}
          control={
            <SettingsSegmentedControl<CursorSdkMcpElicitationMode>
              ariaLabel={promptsEntry.title}
              value={options.mcpElicitation}
              onChange={(mcpElicitation) => save({ mcpElicitation })}
              options={[
                {
                  value: 'first',
                  label: t('accounts.cursorSdk.mcpPrompts.first', 'First turn'),
                  disabled: busy
                },
                {
                  value: 'always',
                  label: t('accounts.cursorSdk.mcpPrompts.always', 'Every turn'),
                  disabled: busy
                },
                {
                  value: 'off',
                  label: t('accounts.cursorSdk.mcpPrompts.off', 'Never'),
                  disabled: busy
                }
              ]}
            />
          }
        />
      </SearchableSetting>
      {error && (
        <p role="alert" className="pb-3 text-settings-detail text-destructive">
          {error}
        </p>
      )}
    </>
  )
}
