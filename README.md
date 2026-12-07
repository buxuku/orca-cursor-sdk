# Orca with Cursor SDK

[Orca](https://github.com/stablyai/orca) with an extra **Cursor SDK** chat provider, built for Apple Silicon Macs. This repository does not contain a fork of Orca. It holds a patch and the provider's adapter, and a daily workflow applies them to the latest stable Orca release and publishes the result.

## Install

```sh
brew install --cask buxuku/tap/orca-cursor-sdk
```

Update with `brew upgrade --cask orca-cursor-sdk`. The DMG is also attached to every [release](https://github.com/buxuku/orca-cursor-sdk/releases).

The app is ad hoc signed and not notarized. Homebrew removes the download quarantine flag during install. For a manual DMG install, run `xattr -dr com.apple.quarantine /Applications/Orca.app` once.

This cask conflicts with the upstream `orca` and `orca@rc` casks because both install `Orca.app`. Orca's own settings and data in `~/.orca` and `~/Library/Application Support/Orca` are shared with the upstream app.

Orca's in-app updater still reads the upstream release feed, so it can offer an update to a stock Orca build that lacks the Cursor SDK provider. Install updates with `brew upgrade`, or set **Settings → Updates** to turn off automatic checks.

Setup and capabilities of the provider are in [`integrations/cursor-sdk/README.md`](integrations/cursor-sdk/README.md).

## How releases are built

[`build-release.yml`](.github/workflows/build-release.yml) runs every day at 01:17 UTC:

1. Reads the latest stable release of `stablyai/orca`. If this repository already has a release for it, the run ends.
2. Checks out that tag, applies [`patches/`](patches) and [`integrations/cursor-sdk`](integrations/cursor-sdk), builds the DMG on a macOS runner, and smoke-tests the packaged ACP bridge.
3. Creates a release named after the upstream version, such as `v1.4.295`, with the DMG and its SHA-256.
4. Renders [`homebrew/orca-cursor-sdk.rb.in`](homebrew/orca-cursor-sdk.rb.in) with the new version and checksum and pushes it to [`buxuku/homebrew-tap`](https://github.com/buxuku/homebrew-tap).

If the patch no longer applies to a new release, the run fails and opens an issue. The last good release stays in place.

To build by hand, run **Actions → Build and release → Run workflow**. Leave **publish** off to only build and download the artifact. Enter an upstream tag to build an older release. A manual publish of a version that is already released becomes `v<version>-r2`, `-r3`, and so on.

### Repository secrets

| Secret                     | Purpose                                                        |
| -------------------------- | -------------------------------------------------------------- |
| `HOMEBREW_TAP_DEPLOY_KEY`  | Private half of a write deploy key on `buxuku/homebrew-tap`.   |

## Updating the patch

The patch is made against the release in [`patches/BASE`](patches/BASE). Upstream releases that change the touched files make it stop applying, which the daily build reports as a failure.

```sh
git clone --depth 1 --branch <new-tag> https://github.com/stablyai/orca.git /tmp/orca
scripts/apply-overlay.sh /tmp/orca      # three-way apply; conflicts are left in the tree
# resolve conflicts, then run Orca's checks
scripts/export-patch.sh /tmp/orca <new-tag>
git add -A && git commit -m "Rebase the patch onto <new-tag>"
```

`export-patch.sh` rewrites `patches/orca-cursor-sdk.patch`, `patches/i18n-en.json`, `patches/BASE`, and `integrations/cursor-sdk` from the Orca checkout, including uncommitted and new files. Strings added to `en.json` are kept in `patches/i18n-en.json` and merged by key, because line-based hunks in that file conflict with nearly every upstream release.

## License

MIT, the same license as Orca. See [LICENSE](LICENSE). Orca is copyright Lovecast Inc.
