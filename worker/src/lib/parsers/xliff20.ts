import { XMLParser } from 'fast-xml-parser'
import { ParsedSegment } from './xliff12'

const parserOptions = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  preserveOrder: true,
  trimValues: false,
}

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

function walkXliff20(nodes: unknown[], result: ParsedSegment[], parentLocked = false) {
  if (!Array.isArray(nodes)) return

  for (const node of nodes) {
    if (typeof node !== 'object' || node === null) continue
    const obj = node as Record<string, unknown>

    for (const key of Object.keys(obj)) {
      if (key === ':@' || key === '#text') continue

      const tagName = key.includes(':') ? key.split(':').pop()! : key

      if (tagName === 'unit') {
        // Propagate translate="no" from unit down to all child segments
        const unitAttrs = (obj[':@'] as Record<string, string>) ?? {}
        const unitLocked = unitAttrs['@_translate'] === 'no'
        if (Array.isArray(obj[key])) {
          walkXliff20(obj[key] as unknown[], result, parentLocked || unitLocked)
        }
      } else if (tagName === 'segment') {
        const segAttrs = (obj[':@'] as Record<string, string>) ?? {}
        const segState = segAttrs['@_state'] ?? ''
        const locked = parentLocked || segState === 'final'
        const children = obj[key] as unknown[]

        let sourceText = ''
        let targetText: string | null = null
        let xliffId: string | null = segAttrs['@_id'] ?? null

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
            xliff_id: xliffId,
            source_text: sourceText,
            target_text: targetText,
            locked,
            metadata: null,
          })
        }
      } else {
        if (Array.isArray(obj[key])) {
          walkXliff20(obj[key] as unknown[], result, parentLocked)
        }
      }
    }
  }
}

export function parseXliff20(content: string): ParsedSegment[] {
  const parser = new XMLParser(parserOptions)
  const parsed = parser.parse(content) as unknown[]
  const result: ParsedSegment[] = []
  walkXliff20(parsed, result)
  return result
}
