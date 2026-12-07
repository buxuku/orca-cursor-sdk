import { translateSearchKeyword } from '../search/settings-search-keywords'
import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'

export const getAccountsCursorSdkSearchEntries = createLocalizedCatalog(() => [
  {
    targetSectionId: 'accounts-cursor-sdk',
    title: translate('accounts.cursorSdk.keyLabel', 'Cursor SDK API key'),
    keywords: [
      ...translateSearchKeyword('accounts.cursorSdk.search.apiKey', 'API key'),
      ...translateSearchKeyword('accounts.cursorSdk.search.models', 'models')
    ]
  },
  {
    targetSectionId: 'accounts-cursor-sdk-user-mcp',
    title: translate('accounts.cursorSdk.userMcp.label', 'Load global Cursor MCP servers'),
    keywords: [
      ...translateSearchKeyword('accounts.cursorSdk.search.mcp', 'MCP'),
      ...translateSearchKeyword('accounts.cursorSdk.search.mcpJson', 'mcp.json'),
      ...translateSearchKeyword('accounts.cursorSdk.search.tools', 'tools')
    ]
  },
  {
    targetSectionId: 'accounts-cursor-sdk-mcp-prompts',
    title: translate('accounts.cursorSdk.mcpPrompts.label', 'MCP sign-in and input prompts'),
    keywords: [
      ...translateSearchKeyword('accounts.cursorSdk.search.mcp', 'MCP'),
      ...translateSearchKeyword('accounts.cursorSdk.search.signIn', 'sign in'),
      ...translateSearchKeyword('accounts.cursorSdk.search.elicitation', 'elicitation')
    ]
  }
])
