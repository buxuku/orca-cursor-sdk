import { resolve } from 'node:path'

const kindByTool = {
  read: 'read',
  grep: 'search',
  glob: 'search',
  ls: 'search',
  edit: 'edit',
  write: 'edit',
  delete: 'delete',
  shell: 'execute',
  webSearch: 'search',
  webFetch: 'fetch',
  generateImage: 'edit',
  task: 'think',
  askQuestion: 'think',
  createPlan: 'think'
}

function toolTitle(name, args) {
  const subject =
    args?.path ??
    args?.filePath ??
    args?.command ??
    args?.query ??
    args?.toolName ??
    args?.description
  return typeof subject === 'string' ? `${name}: ${subject.slice(0, 150)}` : name
}

function textBlock(text) {
  return { type: 'content', content: { type: 'text', text } }
}

function imageBlock(data, mimeType) {
  if (typeof data !== 'string' || !mimeType?.startsWith('image/')) {
    return []
  }
  return [{ type: 'content', content: { type: 'image', data, mimeType } }]
}

function generatedImage(value) {
  const file = value?.filePath
  if (typeof file !== 'string') {
    return []
  }
  const data = value.imageData
  const url = typeof data === 'string' && /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(data)
  const extension = /\.(png|jpe?g|webp|gif)$/i.exec(file)?.[1].toLowerCase()
  const mimeType = extension ? `image/${extension === 'jpg' ? 'jpeg' : extension}` : undefined
  return [textBlock(file), ...imageBlock(url ? url[2] : data, url ? url[1] : mimeType)]
}

function toolContent(name, result, cwd) {
  const value = result?.value ?? result?.success ?? result
  if (value == null) {
    return []
  }
  if (name === 'generateImage' && value.filePath) {
    return generatedImage(value)
  }
  if (typeof value.diffString === 'string') {
    return [textBlock(value.diffString.slice(0, 32000))]
  }
  if (typeof value.error === 'string') {
    return [textBlock(value.error)]
  }
  const entries = Array.isArray(value)
    ? value
    : Array.isArray(value.content)
      ? value.content
      : [value]
  return entries.flatMap((part) => {
    if (part?.type === 'image') {
      return imageBlock(part.data, part.mimeType)
    }
    if (part?.image) {
      return imageBlock(part.image.data, part.image.mimeType ?? 'image/png')
    }
    if (typeof part?.text?.text === 'string') {
      return [textBlock(part.text.text)]
    }
    if (part?.type === 'text' && typeof part.text === 'string') {
      return [textBlock(part.text)]
    }
    if (
      part &&
      typeof part === 'object' &&
      typeof part.path === 'string' &&
      typeof part.newText === 'string'
    ) {
      const path = resolve(cwd, part.path)
      return [{ type: 'diff', path, oldText: part.oldText ?? null, newText: part.newText }]
    }
    return [textBlock(typeof part === 'string' ? part : JSON.stringify(part).slice(0, 32000))]
  })
}

export async function publishRun(run, session, update) {
  const running = new Set()
  for await (const event of run.stream()) {
    if (event.type === 'assistant') {
      for (const block of event.message.content) {
        if (block.type === 'text' && block.text) {
          await update({ sessionUpdate: 'agent_message_chunk', content: block })
        }
      }
    } else if (event.type === 'thinking' && event.text) {
      await update({
        sessionUpdate: 'agent_thought_chunk',
        content: { type: 'text', text: event.text }
      })
    } else if (event.type === 'tool_call') {
      const toolCallId = `${run.id}:${event.call_id}`
      const kind = kindByTool[event.name] ?? 'other'
      const alreadyStarted = running.has(toolCallId)
      running.add(toolCallId)
      const result = event.result?.value ?? event.result?.success ?? event.result
      const status = result?.isError
        ? 'failed'
        : { running: 'in_progress', completed: 'completed', error: 'failed' }[event.status]
      const path = event.args?.path ?? event.args?.filePath
      await update({
        sessionUpdate: alreadyStarted ? 'tool_call_update' : 'tool_call',
        toolCallId,
        kind,
        status,
        ...(!alreadyStarted || event.args ? { title: toolTitle(event.name, event.args) } : {}),
        ...(typeof path === 'string' ? { locations: [{ path: resolve(session.cwd, path) }] } : {}),
        ...(event.args ? { rawInput: event.args } : {}),
        ...(event.status !== 'running'
          ? { content: toolContent(event.name, event.result, session.cwd) }
          : {})
      })
    } else if (event.type === 'usage') {
      const context = session.selection.parameters.context
      const match = typeof context === 'string' && /^(\d+)(k)?$/i.exec(context)
      if (match && event.usage.inputTokens > 0) {
        const size = Number(match[1]) * (match[2] ? 1000 : 1)
        await update({ sessionUpdate: 'usage_update', size, used: event.usage.inputTokens })
      }
    }
  }
}
