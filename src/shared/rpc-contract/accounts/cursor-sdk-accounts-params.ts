import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const CursorSdkApiKeyParams = lazyZodSchema(() =>
  z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('status') }),
    z.strictObject({ action: z.literal('save'), apiKey: z.string().trim().min(1).max(4096) }),
    z.strictObject({ action: z.literal('clear') })
  ])
)

export type CursorSdkApiKeyStatus = {
  available: boolean
  source: 'saved' | 'environment' | 'unreadable' | 'missing'
}

export const CURSOR_SDK_MCP_ELICITATION_MODES = ['first', 'always', 'off'] as const
export type CursorSdkMcpElicitationMode = (typeof CURSOR_SDK_MCP_ELICITATION_MODES)[number]

export const CursorSdkOptionsParams = lazyZodSchema(() =>
  z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('status') }),
    z.strictObject({
      action: z.literal('save'),
      userMcp: z.boolean().optional(),
      mcpElicitation: z.enum(CURSOR_SDK_MCP_ELICITATION_MODES).optional()
    })
  ])
)

/** What new Cursor SDK chats on the host launch with: a saved choice, else the host's environment. */
export type CursorSdkOptionsStatus = {
  userMcp: boolean
  mcpElicitation: CursorSdkMcpElicitationMode
}
