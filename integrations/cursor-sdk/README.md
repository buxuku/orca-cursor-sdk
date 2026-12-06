# Cursor SDK for Orca

Orca launches this ACP adapter through the existing Cursor **Command** setting. The adapter calls the official `@cursor/sdk` local agent in the current Orca workspace. It works with a stock Orca installation and requires no changes to the Electron application or HTTP gateway.

## Setup

1. On the machine running the Orca session, install Node.js 22.13 or newer and run `npm ci` in `integrations/cursor-sdk`.
2. Store your API key as `CURSOR_API_KEY=your_key` in an env file outside the repository with owner-only permissions (`chmod 600`).
3. In Orca settings, set the Cursor **Command** to the following, using your own absolute paths. Open a Cursor **Chat** in a workspace. Orca supplies the ACP arguments.

```text
"/absolute/path/to/node" --env-file="/absolute/path/cursor-sdk.env" "/absolute/path/to/orca-cursor-sdk/integrations/cursor-sdk/cursor-sdk.mjs"
```

## macOS installer

The Apple Silicon DMG bundles Node.js and the adapter. After installing `Orca.app` in Applications, set the Cursor **Command** to the following and replace `/absolute/path/cursor-sdk.env` with your private env file path.

For a paired Orca host, save the command in that host's settings and use the absolute path on that machine. Orca passes `--env-file` directly to Node, so write out the home directory in the path, for example `/Users/yourname/cursor-sdk.env`.

```text
"/Applications/Orca.app/Contents/Helpers/Orca Agents.app/Contents/MacOS/Orca Agents" --env-file="/absolute/path/cursor-sdk.env" "/Applications/Orca.app/Contents/Resources/cursor-sdk/cursor-sdk.mjs"
```

The DMG uses ad hoc signing and has no Apple notarization.

## Optional SDK browser sign-in

`Cursor.auth.login()` opens a browser to issue and store an SDK API key. The adapter prioritizes `CURSOR_API_KEY` over that stored key. For a source checkout, run `node cursor-sdk.mjs login` and use the source command above without `--env-file`. For the DMG, run the bundled command below with `login`, then set the Cursor **Command** to that path alone.

```text
/Applications/Orca.app/Contents/Resources/cursor-sdk/cursor-sdk
```

## Chat capabilities

- The model menu uses the authenticated account's Cursor SDK catalog, including Fast and reasoning effort when offered. In Chat, use `/model-param` to list the active model's parameters and `/model-param <id> <value>` to set one. Choices come from the SDK catalog, and settings are saved per session.
- Agent and Plan mode, streaming replies and thinking, tool calls, image attachments, stop, and `/compact` run through the SDK. SDK checkpoints support conversation resume. Existing Cursor CLI or gateway conversations cannot be resumed by this adapter.
- The adapter reads the user's `mcp.json` under `CURSOR_CONFIG_DIR` (default `~/.cursor`) and forwards MCP servers supplied by Orca using stdio, Streamable HTTP, or SSE. Set `ORCA_CURSOR_SDK_PROJECT_MCP=1` to also load `.cursor/mcp.json` from workspaces you trust. For duplicate names, project entries take precedence, followed by user entries and then servers supplied by Orca. Cursor's sandbox, auto-review availability, and MCP policy govern execution. Orca's per-tool Ask cards do not control SDK tool calls.
- Cursor controls the availability of hosted search and image generation for each account and model. The adapter renders image data carried by SDK tool results when available.

## Environment variables

Set these in the environment of the adapter, for example in the same Node env file.

| Variable                          | Behavior                                                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ORCA_CURSOR_SDK_MODEL`           | Model ID for a new chat. Defaults to the SDK's `default` model or the first catalog entry.                                                        |
| `ORCA_CURSOR_SDK_TEAM_ID`         | Optional numeric Cursor team ID.                                                                                                                  |
| `ORCA_CURSOR_SDK_TOOLS`           | Comma-separated SDK tool allowlist. When unset, Cursor selects its standard toolset. Example: `read,edit,grep,glob,shell,mcp,webSearch,webFetch`. |
| `ORCA_CURSOR_SDK_SETTING_SOURCES` | Comma-separated Cursor settings sources. Defaults to `project,user,team,mdm,plugins`. An empty value disables ambient settings.                   |
| `ORCA_CURSOR_SDK_PROJECT_MCP`     | Set to `1` to load the workspace MCP file when the project setting source is enabled.                                                             |
| `ORCA_CURSOR_SDK_SANDBOX`         | SDK sandbox and auto-review are enabled by default where supported. Set to `0` to run with the agent process's host permissions.                  |
| `ORCA_CURSOR_SDK_STATE_DIR`       | SDK checkpoints and adapter state. Defaults to `orca-sdk-sessions` under `CURSOR_CONFIG_DIR` or `~/.cursor`.                                      |

To switch back, restore the previous Cursor command and open a new chat. Keep the state directory if you plan to return to SDK chats. Sessions are bound to their workspace and credential identity.

## Updating the local fork

This branch starts at Orca `v1.4.291`. Fetch tags from `upstream` and rebase `cursor-sdk` onto the desired Orca release. The changes are confined to this directory. After rebasing, run `npm ci && npm test` here and open a new Cursor Chat to check the command override and SDK model discovery.
