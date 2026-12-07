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
