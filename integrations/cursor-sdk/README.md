# Cursor SDK in Orca

The Apple Silicon DMG bundles the Cursor SDK provider. On a paired workspace, install this build on the desktop and on the execution host.

1. Open **Settings → Accounts** and select the workspace host, such as `home`.
2. Under **Cursor SDK**, paste the API key and select **Verify and save**. Orca checks the host's model catalog before saving the key in encrypted host storage. A host with `CURSOR_API_KEY` in the Cursor SDK launch environment can use that key too.
3. Choose **Cursor SDK** when opening a new chat. Choose **Cursor** for the original CLI chat, which uses `cursor-agent` and its own login.

Replacing the API key in **Settings → Accounts** keeps the local checkpoint for the same Orca chat, workspace, and configured team. The next successful open binds older checkpoints to that chat. Subsequent messages use the new key, so only use a key authorized to receive the conversation history.

The previous integration's documented Cursor Command override is moved out of the Cursor CLI entry. Its referenced env file remains available to those older chats. Keep the original file and state directory until those chats have been verified after upgrade.

For development, prepare an Orca checkout with `scripts/apply-overlay.sh` from the [orca-cursor-sdk](https://github.com/buxuku/orca-cursor-sdk) repository, then run `npm ci` in `integrations/cursor-sdk` before starting Orca. GitHub Actions builds the DMG from the latest stable Orca release plus that repository's patch. The DMG uses ad hoc signing.

## Chat capabilities

- The model menu uses the authenticated account's Cursor SDK catalog, including Fast and reasoning effort when offered. In Chat, use `/model-param` to list the active model's parameters and `/model-param <id> <value>` to set one. Choices come from the SDK catalog, and settings are saved per session.
- Agent and Plan mode, streaming replies and thinking, tool calls, image attachments, stop, and `/compact` run through the SDK. SDK checkpoints support conversation resume. Existing CLI chats remain in Cursor and keep using its native session store.
- The adapter forwards the MCP servers Orca supplies (Settings → MCP, scoped per workspace, and a bot's own) using stdio, Streamable HTTP, or SSE. It does not read the global `mcp.json` under `CURSOR_CONFIG_DIR` (default `~/.cursor`), which Orca cannot scope: import those servers in Orca's MCP settings, or turn on **Load global Cursor MCP servers** under Settings → Accounts → Cursor SDK (`ORCA_CURSOR_SDK_USER_MCP=1`) to load the file anyway. Set `ORCA_CURSOR_SDK_PROJECT_MCP=1` to also load `.cursor/mcp.json` from workspaces you trust. For duplicate names, project entries take precedence, followed by user entries and then servers supplied by Orca. Cursor's sandbox, auto-review availability, and MCP policy govern execution. Orca's per-tool Ask cards do not control SDK tool calls.
- Cursor controls the availability of hosted search and image generation for each account and model. The adapter renders image data carried by SDK tool results when available.

## Environment variables

`ORCA_CURSOR_SDK_USER_MCP` and `ORCA_CURSOR_SDK_MCP_ELICITATION` also have settings under **Settings → Accounts → Cursor SDK** (select the workspace host first). A choice saved there overrides the variable on that host. The other variables have no settings row: export them in the login shell of the execution host, for example `export ORCA_CURSOR_SDK_USER_MCP=1` in `~/.zshrc`. Chats inherit the login-shell environment while **Settings → Chat → Use your shell environment** is on (the default); when it is off, add the variable names under **Variables to pass from your shell**. Orca re-reads the shell environment at most every 10 seconds, so a chat started right after an edit can still see the old values.

| Variable                          | Behavior                                                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ORCA_CURSOR_SDK_MODEL`           | Model ID for a new chat. Defaults to the SDK's `default` model or the first catalog entry.                                                                 |
| `ORCA_CURSOR_SDK_TEAM_ID`         | Optional numeric Cursor team ID.                                                                                                                           |
| `ORCA_CURSOR_SDK_TOOLS`           | Comma-separated SDK tool allowlist. When unset, Cursor selects its standard toolset. Example: `read,edit,grep,glob,shell,mcp,webSearch,webFetch`.          |
| `ORCA_CURSOR_SDK_SETTING_SOURCES` | Comma-separated Cursor settings sources. The Cursor SDK provider defaults to `project,team,mdm`.                                                           |
| `ORCA_CURSOR_SDK_PROJECT_MCP`     | Set to `1` to load the workspace MCP file when the project setting source is enabled.                                                                      |
| `ORCA_CURSOR_SDK_USER_MCP`        | Set to `1` to also load the global `mcp.json` (unscoped by workspace or bot). Orca's own MCP list is always used.                                          |
| `ORCA_CURSOR_SDK_MCP_ELICITATION` | MCP sign-in prompts: `first` (default) on a session's first turn, `always` on every turn, `off` never. Each offered turn reconnects all MCP servers (~7s). |
| `ORCA_CURSOR_SDK_SANDBOX`         | SDK sandbox and auto-review are enabled by default where supported. Set to `0` to run with the agent process's host permissions.                           |
| `ORCA_CURSOR_SDK_STATE_DIR`       | SDK checkpoints and adapter state. Defaults to `orca-sdk-sessions` under `CURSOR_CONFIG_DIR` or `~/.cursor`.                                               |

Set `ORCA_CURSOR_SDK_SETTING_SOURCES=project,user,team,mdm,plugins` to include ambient user settings, plugins, and the user's MCP file. An empty value disables ambient settings and MCP file discovery.

## Updating the patch

The patch is made against one Orca release and re-exported when a newer release changes the files it touches. See "Updating the patch" in the [repository README](https://github.com/buxuku/orca-cursor-sdk#updating-the-patch). Run the adapter tests, then verify both providers and resume an SDK chat before distributing a build.
