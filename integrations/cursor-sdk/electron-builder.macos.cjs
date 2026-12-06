const { chmod } = require('node:fs/promises')
const { join } = require('node:path')
const orca = require('../../config/electron-builder.config.cjs')

module.exports = {
  ...orca,
  publish: null,
  files: [...orca.files, '!integrations{,/**/*}'],
  mac: {
    ...orca.mac,
    identity: '-',
    target: [{ target: 'dmg', arch: ['arm64'] }],
    extraResources: [
      ...orca.mac.extraResources,
      {
        from: 'integrations/cursor-sdk',
        to: 'cursor-sdk',
        filter: ['cursor-sdk', '*.mjs', 'README.md', 'package.json', 'node_modules/**/*']
      }
    ]
  },
  dmg: { ...orca.dmg, artifactName: 'orca-cursor-sdk-macos-${arch}.${ext}' },
  async afterPack(context) {
    await orca.afterPack(context)
    await chmod(
      join(context.appOutDir, 'Orca.app', 'Contents', 'Resources', 'cursor-sdk', 'cursor-sdk'),
      0o755
    )
  }
}
