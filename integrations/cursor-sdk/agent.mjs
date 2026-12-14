import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  Agent,
  AgentNotFoundError,
  AuthenticationError,
  Cursor,
  createAgentPlatform
} from '@cursor/sdk'
import { agent, PROTOCOL_VERSION, RequestError } from '@agentclientprotocol/sdk/unstable'
import {
  configOptions,
  contextWindow,
  initialSelection,
  modelCatalog,
  sdkModel,
  setOption
} from './models.mjs'
import { acpMcpServers, mcpForRun } from './mcp-servers.mjs'
import { sdkPrompt } from './prompt-blocks.mjs'
import { publishRun } from './run-stream.mjs'
import { agentStore, loadSession, saveSession, sdkSessionId, workspace } from './session-store.mjs'

const commands = [
  { name: 'compact', description: 'Summarize this conversation to free context' },
  {
    name: 'model-param',
    description: 'Inspect or set a Cursor model parameter',
    input: { hint: 'parameter value' }
  }
]

function providerError(error) {
  if (error instanceof RequestError) {
    return error
  }
  if (error instanceof AuthenticationError) {
    return RequestError.authRequired(
      undefined,
      'Cursor SDK authentication failed. Check the API key on this host.'
    )
  }
  return RequestError.internalError(undefined, error.message)
}

function mcpElicitation(ctx, signal) {
  return async (request) => {
    const reply = await ctx
      .request(
        'cursor/ask_question',
        {
          title: `Connect MCP server ${request.serverName}`,
          questions: [
            {
              id: request.elicitationId,
              prompt: `${request.message}\n\nOpen ${request.url} in your browser. Continue after completing the sign-in.`,
              options: [
                { id: 'accept', label: 'Sign-in completed' },
                { id: 'decline', label: 'Skip' }
              ]
            }
          ]
        },
        { signal }
      )
      .catch(() => undefined)
    const selected = reply?.outcome?.answers?.[0]?.selectedOptionIds
    return { action: selected?.includes('accept') ? 'accept' : 'decline' }
  }
}

// A handler makes the SDK rebuild a per-run MCP lease, respawning and reconnecting every MCP server (~7s/turn).
function mcpElicitationOptions(session, client, signal) {
  const mode = process.env.ORCA_CURSOR_SDK_MCP_ELICITATION ?? 'first'
  const attach = mode === 'always' || (mode !== 'off' && !session.mcpElicitationOffered)
  session.mcpElicitationOffered = true
  return attach ? { local: { onMcpElicitation: mcpElicitation(client, signal) } } : {}
}

// A model call's input is the whole prompt, so the latest one is the live context; the turn's usage event sums every call.
function contextUsageReporter(size, update) {
  return async ({ update: delta }) => {
    if (delta.type === 'model-call-completed' && delta.usage.inputTokens > 0) {
      await update({ sessionUpdate: 'usage_update', size, used: delta.usage.inputTokens }).catch(
        () => undefined
      )
    }
  }
}

export function createCursorAgent(access, account, { requiresKey = false } = {}) {
  const sessions = new Map()
  let closing = false
  const configuredModel = process.env.ORCA_CURSOR_SDK_MODEL
  const settingsOverride = process.env.ORCA_CURSOR_SDK_SETTING_SOURCES
  // Ambient user and plugin context can add latency on every turn. Keep the legacy launch defaults.
  const settingSources = (
    settingsOverride ?? (requiresKey ? 'project,team,mdm' : 'project,user,team,mdm,plugins')
  )
    .split(',')
    .map((source) => source.trim())
    .filter(Boolean)
  // Orca's MCP list is scoped per workspace and bot; ~/.cursor/mcp.json is neither, so it is opt-in.
  const mcpSettingSources =
    settingsOverride === undefined
      ? process.env.ORCA_CURSOR_SDK_USER_MCP === '1'
        ? ['project', 'user']
        : ['project']
      : settingSources
  let catalog
  const getCatalog = async () => {
    if (requiresKey && !access.apiKey) {
      throw RequestError.authRequired(
        undefined,
        'Set a Cursor SDK API key in Settings → Accounts on this host.'
      )
    }
    return (catalog ??= Cursor.models.list(access).catch((error) => {
      catalog = undefined
      throw providerError(error)
    }))
  }
  const app = agent()

  function getSession(id) {
    const session = sessions.get(id)
    if (!session || session.closed) {
      throw RequestError.sessionNotFound(id)
    }
    return session
  }

  async function workspaceOptions(session) {
    const sandbox = process.env.ORCA_CURSOR_SDK_SANDBOX !== '0'
    const tools = process.env.ORCA_CURSOR_SDK_TOOLS
    return {
      ...access,
      mcpServers: await mcpForRun(session.cwd, mcpSettingSources, session.mcpServers),
      ...(tools !== undefined
        ? {
            tools: tools
              .split(',')
              .map((tool) => tool.trim())
              .filter(Boolean)
          }
        : {}),
      local: {
        cwd: session.cwd,
        settingSources,
        sandboxOptions: { enabled: sandbox },
        autoReview: sandbox
      }
    }
  }

  function warmWorkspace(session) {
    const warming = workspaceOptions(session)
      .then(async (options) => {
        const platform = await createAgentPlatform({
          localStore: session.store,
          workspaceRef: session.cwd
        })
        return platform.prewarmLocalWorkspace(options)
      })
      .catch(() => undefined)
    let releasing
    return () => (releasing ??= warming.then((release) => release?.()).catch(() => undefined))
  }

  async function openAgent(session, compact) {
    const workspace = await workspaceOptions(session)
    const model = session.model
    const mode = session.selection.mode
    const cached = session.agent
    // Regular sends override model and mode per run. summarize() uses the handle's defaults.
    if (
      cached &&
      isDeepStrictEqual(cached.config.mcpServers, workspace.mcpServers) &&
      (!compact || (isDeepStrictEqual(cached.config.model, model) && cached.config.mode === mode))
    ) {
      return cached.handle
    }
    const options = {
      ...workspace,
      model,
      mode,
      local: { ...workspace.local, store: session.store }
    }
    await closeAgent(session)
    if (closing) {
      throw new Error('The Cursor SDK connection is closed')
    }
    const handle = await restoreAgent(session, options)
    if (closing) {
      await handle[Symbol.asyncDispose]()
      throw new Error('The Cursor SDK connection is closed')
    }
    // Keep local runtime and MCP connections alive between turns of the same chat.
    session.agent = { config: { model, mode, mcpServers: workspace.mcpServers }, handle }
    return handle
  }

  async function restoreAgent(session, options) {
    if (session.created) {
      return Agent.resume(session.agentId, options)
    }
    try {
      return await Agent.resume(session.agentId, options)
    } catch (error) {
      if (!(error instanceof AgentNotFoundError)) {
        throw error
      }
      return Agent.create({ ...options, agentId: session.agentId })
    }
  }

  async function closeAgent(session) {
    const agent = session.agent
    session.agent = undefined
    await agent?.handle[Symbol.asyncDispose]()
  }

  async function closeSession(session) {
    try {
      await Promise.all([closeAgent(session), session.releaseWarmup()])
    } finally {
      await session.store.dispose()
    }
  }

  async function registerSession(session, client) {
    const models = await getCatalog()
    session.store = await agentStore(session.id, session.cwd, session.created)
    session.releaseWarmup = warmWorkspace(session)
    try {
      const previous = session.selection
      if (!previous) {
        session.selection = initialSelection(models, configuredModel)
      } else if (!models.some(({ id }) => id === previous.model)) {
        session.selection = { ...initialSelection(models), mode: previous.mode }
      }
      session.model = sdkModel(models, session.selection)
      if (!previous || session.account !== account) {
        await persist(session, previous ?? session.selection)
      }
      const description = await describe(session, client)
      if (closing) {
        throw new Error('The Cursor SDK connection is closed')
      }
      if (sessions.has(session.id)) {
        throw RequestError.invalidParams(undefined, 'Session already loaded')
      }
      sessions.set(session.id, session)
      return description
    } catch (error) {
      await closeSession(session)
      throw error
    }
  }

  async function describe(session, ctx) {
    const models = await getCatalog()
    await ctx.notify('session/update', {
      sessionId: session.id,
      update: { sessionUpdate: 'available_commands_update', availableCommands: commands }
    })
    return { configOptions: configOptions(models, session.selection) }
  }

  async function changeConfig(sessionId, configId, value) {
    const session = getSession(sessionId)
    if (session.operation) {
      throw RequestError.invalidParams(undefined, 'The Cursor SDK session is busy')
    }
    const models = await getCatalog()
    if (session.operation) {
      throw RequestError.invalidParams(undefined, 'The Cursor SDK session is busy')
    }
    const selection = await storeSelection(session, models, configId, value)
    return { configOptions: configOptions(models, selection) }
  }

  async function storeSelection(session, models, id, value) {
    const save = session.saving.then(async () => {
      const selection = setOption(models, session.selection, id, value)
      const model = sdkModel(models, selection)
      await persist(session, selection)
      session.selection = selection
      session.model = model
      return selection
    })
    session.saving = save.then(
      () => undefined,
      () => undefined
    )
    return save
  }

  async function modelParameter(session, command, update) {
    const [, id, value] = command.trim().split(/\s+/, 3)
    const models = await getCatalog()
    if (id && value) {
      if (id === 'model' || id === 'mode') {
        throw RequestError.invalidParams(undefined, 'Select the model or mode from the chat menu')
      }
      await storeSelection(session, models, id, value)
    }
    const options = configOptions(models, session.selection).filter(
      (option) => option.id !== 'model' && option.id !== 'mode'
    )
    const text =
      options
        .map(
          ({ id, currentValue, options }) =>
            `- \`${id}\` = \`${currentValue}\` (${options.map(({ value }) => value).join(', ')})`
        )
        .join('\n') || 'This model has no configurable parameters.'
    await update({
      sessionUpdate: 'config_option_update',
      configOptions: configOptions(models, session.selection)
    })
    await update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } })
  }

  function persist(session, selection) {
    const { cwd, agentId, created } = session
    return saveSession(session.id, { cwd, agentId, selection, account, created })
  }

  app.onRequest('initialize', () => ({
    protocolVersion: PROTOCOL_VERSION,
    agentInfo: { name: 'orca-cursor-sdk', title: 'Cursor SDK', version: '0.1.0' },
    agentCapabilities: {
      loadSession: true,
      mcpCapabilities: { http: true, sse: true },
      promptCapabilities: { image: true, embeddedContext: true }
    }
  }))
  app.onRequest(
    'cursor/list_available_models',
    (value) => value,
    async () => modelCatalog(await getCatalog())
  )
  app.onRequest('session/new', async ({ params: { cwd, mcpServers }, client }) => {
    const agentId = `agent-${randomUUID()}`
    const id = sdkSessionId(agentId)
    const session = {
      id,
      agentId,
      cwd: await workspace(cwd),
      created: false,
      mcpServers: acpMcpServers(mcpServers),
      saving: Promise.resolve()
    }
    return { sessionId: id, ...(await registerSession(session, client)) }
  })
  app.onRequest('session/load', async ({ params: { sessionId, cwd, mcpServers }, client }) => {
    if (sessions.has(sessionId)) {
      throw RequestError.invalidParams(undefined, 'Session already loaded')
    }
    const record = await loadSession(sessionId, await workspace(cwd), account)
    const session = {
      ...record,
      id: sessionId,
      mcpServers: acpMcpServers(mcpServers),
      saving: Promise.resolve()
    }
    return registerSession(session, client)
  })
  app.onRequest('session/set_config_option', ({ params: { sessionId, configId, value } }) =>
    changeConfig(sessionId, configId, value)
  )
  app.onRequest('session/set_mode', async ({ params: { sessionId, modeId } }) => {
    await changeConfig(sessionId, 'mode', modeId)
    return {}
  })
  app.onRequest('session/prompt', async ({ params: { sessionId, prompt }, client, signal }) => {
    const session = getSession(sessionId)
    if (session.operation) {
      throw RequestError.invalidParams(undefined, 'The Cursor SDK session is busy')
    }
    const operation = { controller: new AbortController() }
    session.operation = operation
    let handle
    let cancel
    let completed = false
    const update = (update) => client.notify('session/update', { sessionId, update })
    const cancelled = AbortSignal.any([signal, operation.controller.signal])
    try {
      await session.saving
      if (cancelled.aborted) {
        return { stopReason: 'cancelled' }
      }
      const message = sdkPrompt(prompt)
      if (typeof message === 'string' && /^\/model-param(?:\s|$)/.test(message.trim())) {
        await modelParameter(session, message, update)
        return { stopReason: 'end_turn' }
      }
      const compact = typeof message === 'string' && message.trim() === '/compact'
      handle = await openAgent(session, compact)
      if (!session.created) {
        if (handle.agentId !== session.agentId) {
          throw new Error('Cursor SDK did not honor the requested agent ID')
        }
        session.created = true
        try {
          await persist(session, session.selection)
        } catch (error) {
          session.created = false
          throw error
        }
      }
      if (cancelled.aborted) {
        return { stopReason: 'cancelled' }
      }
      const window = contextWindow(await getCatalog(), session.selection)
      operation.run = compact
        ? await handle.summarize()
        : await handle.send(message, {
            model: session.model,
            mode: session.selection.mode,
            ...(window ? { onDelta: contextUsageReporter(window, update) } : {}),
            ...mcpElicitationOptions(session, client, cancelled)
          })
      void session.releaseWarmup()
      cancel = () => {
        void operation.run.cancel().catch(() => undefined)
      }
      cancelled.addEventListener('abort', cancel, { once: true })
      if (cancelled.aborted) {
        cancel()
      }
      await publishRun(operation.run, session, update)
      const result = await operation.run.wait()
      if (cancelled.aborted || result.status === 'cancelled') {
        return { stopReason: 'cancelled' }
      }
      if (result.status === 'error') {
        throw new Error(result.error?.message ?? 'The Cursor SDK run failed')
      }
      if (compact && result.result) {
        await update({
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: result.result }
        })
      }
      completed = true
      return { stopReason: 'end_turn' }
    } catch (error) {
      if (cancelled.aborted) {
        return { stopReason: 'cancelled' }
      }
      throw providerError(error)
    } finally {
      try {
        if (cancel) {
          cancelled.removeEventListener('abort', cancel)
        }
        if (handle && !completed) {
          await closeAgent(session)
        }
      } finally {
        session.operation = undefined
      }
    }
  })
  app.onNotification('session/cancel', async ({ params: { sessionId } }) => {
    const operation = sessions.get(sessionId)?.operation
    operation?.controller.abort()
  })
  app.onRequest('session/close', async ({ params: { sessionId } }) => {
    const session = getSession(sessionId)
    if (session.operation) {
      throw RequestError.invalidParams(undefined, 'The Cursor SDK session is busy')
    }
    session.closed = true
    try {
      await closeSession(session)
    } finally {
      sessions.delete(sessionId)
    }
    return {}
  })
  return {
    async connect(wire) {
      try {
        await app.connect(wire).closed
      } finally {
        closing = true
        for (const session of sessions.values()) {
          session.operation?.controller.abort()
        }
        await Promise.allSettled(Array.from(sessions.values(), closeSession))
      }
    }
  }
}
