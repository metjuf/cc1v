import { XMLParser } from 'fast-xml-parser'
import { ParsedSegment } from './xliff12'

const parserOptions = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  preserveOrder: true,
  trimValues: false,
}

// memoQ namespace prefixes to capture in metadata
const MQ_ATTR_PREFIXES = ['@_mq:', '@_m:']

function extractText(node: unknown): string {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) {
    return node
      .map((item: unknown) => {
        if (typeof item === 'object' && item !== null) {
          const obj = item as Record<string, unknown>
          if ('#text' in obj) return extractText(obj['#text'])
          for (const key of Object.keys(obj)) {
            if (!key.startsWith('@_') && key !== ':@') return extractText(obj[key])
          }
        }
        return extractText(item)
      })
      .join('')
  }
  if (typeof node === 'object' && node !== null) {
    const obj = node as Record<string, unknown>
    if ('#text' in obj) return extractText(obj['#text'])
    for (const key of Object.keys(obj)) {
      if (!key.startsWith('@_') && key !== ':@') return extractText(obj[key])
    }
  }
  return ''
}

function extractMqMetadata(attrs: Record<string, string>): Record<string, string> {
  const metadata: Record<string, string> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (MQ_ATTR_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      metadata[key] = value
    }
  }
  return metadata
}

function walkMxliff(nodes: unknown[], result: ParsedSegment[]) {
  if (!Array.isArray(nodes)) return

  for (const node of nodes) {
    if (typeof node !== 'object' || node === null) continue
    const obj = node as Record<string, unknown>

    for (const key of Object.keys(obj)) {
      if (key === ':@' || key === '#text') continue

      const tagName = key.includes(':') ? key.split(':').pop()! : key

      if (tagName === 'trans-unit') {
        const attrs = (obj[':@'] as Record<string, string>) ?? {}
        const children = obj[key] as unknown[]

        let sourceText = ''
        let targetText: string | null = null
        const metadata = extractMqMetadata(attrs)

        // Locking signals: standard translate="no" or memoQ mq:locked="true"
        const locked =
          attrs['@_translate'] === 'no' ||
          attrs['@_mq:locked'] === 'true' ||
          attrs['@_m:locked'] === 'true'

        if (Array.isArray(children)) {
          for (const child of children) {
            if (typeof child !== 'object' || child === null) continue
            const childObj = child as Record<string, unknown>
            if ('source' in childObj) sourceText = extractText(childObj['source'])
            if ('target' in childObj) targetText = extractText(childObj['target']) || null
          }
        }

        if (sourceText.trim()) {
          result.push({
            xliff_id: attrs['@_id'] ?? null,
            source_text: sourceText,
            target_text: targetText,
            locked,
            metadata: Object.keys(metadata).length > 0 ? metadata : null,
          })
        }
      } else {
        if (Array.isArray(obj[key])) {
          walkMxliff(obj[key] as unknown[], result)
        }
      }
    }
  }
}

export function parseMxliff(content: string): ParsedSegment[] {
  const parser = new XMLParser(parserOptions)
  const parsed = parser.parse(content) as unknown[]
  const result: ParsedSegment[] = []
  walkMxliff(parsed, result)
  return result
}
