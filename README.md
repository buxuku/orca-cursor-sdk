# Orca with Cursor SDK

[Orca](https://github.com/stablyai/orca) with an extra **Cursor SDK** chat provider, built for Apple Silicon Macs. The `cursor-sdk` branch is the development checkout. `main` holds the patch and adapter used to build releases against stable Orca tags.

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

[`build-release.yml`](.github/workflows/build-release.yml) runs daily at 01:17 UTC and after a successful **Orca Cursor SDK macOS** push build on `cursor-sdk`.

The workflow checks the latest `cursor-sdk` commit for a successful branch build. It merges changes since [`patches/CURSOR_SDK`](patches/CURSOR_SDK) from `integrations/cursor-sdk`, `src`, `mobile/src` and `config` into `main`. For changes to Orca itself, it regenerates the patch against [`patches/BASE`](patches/BASE). If the source history is rewritten or a merge conflicts, reconcile the changes manually and update the recorded source commit. The daily run retries missed syncs and builds.

Each automated run takes the following steps.

1. Reads the latest stable release of `stablyai/orca`. Skips packaging if the latest revision for that tag already includes the recorded SDK commit.
2. Checks out that tag, applies [`patches/`](patches) and [`integrations/cursor-sdk`](integrations/cursor-sdk), builds the DMG on a macOS runner, and smoke-tests the packaged ACP bridge.
3. Creates a release with the DMG, SHA-256 and the source commit IDs. An SDK update on the same upstream tag publishes a revision such as `v1.4.309-r2`.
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
