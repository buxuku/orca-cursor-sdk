import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stripRetiredGlobalSettings } from '../persistence/applying-settings/terminal-settings-migrations'
import { readLegacyCursorSdkEnvironment } from './cursor-sdk-legacy-command'

describe('Cursor SDK command migration', () => {
  it('preserves the old SDK checkpoint inputs without moving a custom Cursor CLI command', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'orca-cursor-sdk-migration-'))
    try {
      const file = join(folder, 'sdk settings.env')
      const program =
        '/Applications/Orca.app/Contents/Helpers/Orca Agents.app/Contents/MacOS/Orca Agents'
      const entry = '/Applications/Orca.app/Contents/Resources/cursor-sdk/cursor-sdk.mjs'
      const command = `"${program}" --env-file="${file}" "${entry}"`
      await writeFile(
        file,
        'CURSOR_API_KEY=original-key\nORCA_CURSOR_SDK_STATE_DIR=/state\nNODE_OPTIONS=ignored'
      )
      const migrated = stripRetiredGlobalSettings({ agentCmdOverrides: { cursor: command } })
      expect(migrated.agentCmdOverrides).toEqual({ 'cursor-sdk': command })
      expect(stripRetiredGlobalSettings(migrated)).toEqual(migrated)
      expect(
        await readLegacyCursorSdkEnvironment(migrated.agentCmdOverrides?.['cursor-sdk'])
      ).toEqual({
        CURSOR_API_KEY: 'original-key',
        ORCA_CURSOR_SDK_STATE_DIR: '/state'
      })
      const cli = { agentCmdOverrides: { cursor: 'cursor-agent --model auto' } }
      expect(stripRetiredGlobalSettings(cli)).toEqual(cli)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })
})
