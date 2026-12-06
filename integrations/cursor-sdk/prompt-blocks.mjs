import { fileURLToPath } from 'node:url'

export function sdkPrompt(blocks) {
  const text = []
  const images = []
  for (const block of blocks) {
    switch (block.type) {
      case 'text':
        text.push(block.text)
        break
      case 'image':
        images.push({ data: block.data, mimeType: block.mimeType })
        break
      case 'resource_link': {
        const uri = block.uri.startsWith('file:') ? fileURLToPath(block.uri) : block.uri
        text.push(`Attached resource: ${block.name} (${uri})`)
        break
      }
      case 'resource': {
        const resource = block.resource
        if ('text' in resource) {
          text.push(`Attached resource: ${resource.uri}\n${resource.text}`)
        } else if (resource.mimeType?.startsWith('image/')) {
          images.push({ data: resource.blob, mimeType: resource.mimeType })
        } else {
          text.push(`Attached resource: ${resource.uri}`)
        }
        break
      }
    }
  }
  return images.length ? { text: text.join('\n\n'), images } : text.join('\n\n')
}
