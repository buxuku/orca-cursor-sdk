import type { TuiAgent } from './tui-agent'

/** Agents that run only as a chat from a program bundled with Orca: no CLI to detect, install, or override. */
const BUNDLED_CHAT_ONLY_AGENTS: ReadonlySet<TuiAgent> = new Set<TuiAgent>(['cursor-sdk'])

export function isBundledChatOnlyAgent(agent: TuiAgent): boolean {
  return BUNDLED_CHAT_ONLY_AGENTS.has(agent)
}
