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
  }
])
