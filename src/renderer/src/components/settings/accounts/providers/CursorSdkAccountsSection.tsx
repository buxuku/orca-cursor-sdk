import { useEffect, useId, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { CursorSdkApiKeyStatus } from '../../../../../../shared/rpc-contract/accounts/cursor-sdk-accounts-params'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { getAccountsCursorSdkSearchEntries } from '../accounts-cursor-sdk-search'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { CursorSdkOptionsSettings } from './CursorSdkOptionsSettings'
import type { UsageCredentialHost } from '../usage/usage-credential-host'

type Action = { action: 'status' | 'clear' } | { action: 'save'; apiKey: string }

function callApiKey(owner: RuntimeClientTarget, params: Action) {
  return callRuntimeRpc<CursorSdkApiKeyStatus>(owner, 'accounts.cursorSdkApiKey', params, {
    timeoutMs: 45_000,
    background: params.action === 'status'
  })
}

export function CursorSdkAccountsSection({
  host
}: {
  host: UsageCredentialHost
}): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const [status, setStatus] = useState<CursorSdkApiKeyStatus | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const environmentId = host.owner.kind === 'environment' ? host.owner.environmentId : undefined

  useEffect(() => {
    let current = true
    const owner = environmentId
      ? { kind: 'environment' as const, environmentId }
      : { kind: 'local' as const }
    void callApiKey(owner, { action: 'status' }).then(
      (next) => {
        if (current) {
          setStatus(next)
        }
      },
      () => {
        if (current) {
          setError(
            t(
              'accounts.cursorSdk.statusFailed',
              'Could not read Cursor SDK status. Check the host connection and Orca version.'
            )
          )
        }
      }
    )
    return () => {
      current = false
    }
  }, [environmentId, t])

  const change = (action: Action): void => {
    setBusy(true)
    setError('')
    void callApiKey(host.owner, action)
      .then((next) => {
        setStatus(next)
        setDraft('')
      })
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error
            ? cause.message
            : t('accounts.cursorSdk.changeFailed', 'Could not update this API key.')
        )
      })
      .finally(() => setBusy(false))
  }

  const saved = status?.source === 'saved' || status?.source === 'unreadable'
  const description = !status
    ? t('accounts.cursorSdk.checking', 'Checking this host…')
    : !status.available
      ? t('accounts.cursorSdk.unavailable', 'Install an Orca build with Cursor SDK on this host.')
      : status.source === 'saved'
        ? t('accounts.cursorSdk.saved', 'API key verified and stored on this host.')
        : status.source === 'unreadable'
          ? t('accounts.cursorSdk.unreadable', 'Replace or clear the saved key on this host.')
          : status.source === 'environment'
            ? t('accounts.cursorSdk.environment', 'Using CURSOR_API_KEY from this host.')
            : t('accounts.cursorSdk.missing', 'Paste a Cursor API key to load models on this host.')

  return (
    <SettingsGroup
      title={
        <span className="flex items-center gap-2">
          <AgentIcon agent="cursor" size={16} />
          {t('accounts.cursorSdk.title', 'Cursor SDK')}
        </span>
      }
    >
      <SearchableSetting
        title={t('accounts.cursorSdk.keyLabel', 'Cursor SDK API key')}
        id="accounts-cursor-sdk"
        description={description}
        keywords={getAccountsCursorSdkSearchEntries()[0].keywords}
      >
        <p className="mb-2 text-settings-detail text-muted-foreground">{description}</p>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (draft.trim() && !busy) {
              change({ action: 'save', apiKey: draft })
            }
          }}
        >
          <Input
            id={id}
            aria-label={t('accounts.cursorSdk.keyLabel', 'Cursor SDK API key')}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className="w-44"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={draft}
            disabled={!status?.available || busy}
            placeholder={
              saved
                ? t('accounts.cursorSdk.replace', 'Replacement key')
                : t('accounts.cursorSdk.paste', 'Paste API key')
            }
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="submit"
            size="sm"
            className="w-32"
            disabled={!status?.available || !draft.trim() || busy}
          >
            {busy
              ? t('accounts.cursorSdk.pending', 'Working…')
              : t('accounts.cursorSdk.save', 'Verify and save')}
          </Button>
          {saved && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => change({ action: 'clear' })}
            >
              {t('accounts.cursorSdk.clear', 'Clear')}
            </Button>
          )}
          {error && (
            <p
              role="alert"
              id={`${id}-error`}
              className="w-full text-settings-detail text-destructive"
            >
              {error}
            </p>
          )}
        </form>
      </SearchableSetting>
      {status?.available && <CursorSdkOptionsSettings host={host} />}
    </SettingsGroup>
  )
}
