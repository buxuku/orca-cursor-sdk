const { chmod, cp } = require('node:fs/promises')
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
        filter: ['cursor-sdk', '*.mjs', 'README.md', 'package.json']
      }
    ]
  },
  dmg: { ...orca.dmg, artifactName: 'orca-cursor-sdk-macos-${arch}.${ext}' },
  async afterPack(context) {
    await orca.afterPack(context)
    const sdk = join(context.appOutDir, 'Orca.app', 'Contents', 'Resources', 'cursor-sdk')
    // Electron Builder's file matcher excludes nested node_modules from extraResources.
    await cp(join(__dirname, 'node_modules'), join(sdk, 'node_modules'), {
      recursive: true,
      verbatimSymlinks: true
    })
    await chmod(join(sdk, 'cursor-sdk'), 0o755)
  }
}
