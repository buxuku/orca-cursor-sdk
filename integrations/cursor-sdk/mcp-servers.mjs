import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

async function readConfiguredServers(path) {
  const raw = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') {
      return '{}'
    }
    throw error
  })
  const { mcpServers = {} } = JSON.parse(raw)
  if (!mcpServers || typeof mcpServers !== 'object' || Array.isArray(mcpServers)) {
    throw new Error(`Invalid mcpServers in ${path}`)
  }
  return mcpServers
}

export async function mcpForRun(cwd, settingSources, sessionServers) {
  const configDirectory = process.env.CURSOR_CONFIG_DIR || join(homedir(), '.cursor')
  const user = settingSources.includes('all') || settingSources.includes('user')
  const project = settingSources.includes('all') || settingSources.includes('project')
  const [userServers, projectServers] = await Promise.all([
    user ? readConfiguredServers(join(configDirectory, 'mcp.json')) : {},
    project && process.env.ORCA_CURSOR_SDK_PROJECT_MCP === '1'
      ? readConfiguredServers(join(cwd, '.cursor', 'mcp.json'))
      : {}
  ])
  const servers = { ...sessionServers, ...userServers, ...projectServers }
  return Object.fromEntries(
    Object.entries(servers).filter(([, server]) => server?.disabled !== true)
  )
}

export function acpMcpServers(servers) {
  return Object.fromEntries(
    servers.map((server) => {
      if (server.type === 'http' || server.type === 'sse') {
        return [
          server.name,
          {
            type: server.type,
            url: server.url,
            headers: Object.fromEntries(server.headers.map(({ name, value }) => [name, value]))
          }
        ]
      }
      return [
        server.name,
        {
          type: 'stdio',
          command: server.command,
          args: server.args,
          env: Object.fromEntries(server.env.map(({ name, value }) => [name, value]))
        }
      ]
    })
  )
}
