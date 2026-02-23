import { XMLParser } from 'fast-xml-parser'

export interface ParsedSegment {
  xliff_id: string | null
  source_text: string
  target_text: string | null
  locked: boolean
  metadata: Record<string, unknown> | null
}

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
          // inline elements like <g>, <ph>, <bpt>, <ept> — extract their text content
          for (const key of Object.keys(obj)) {
            if (!key.startsWith('@_') && key !== ':@') {
              return extractText(obj[key])
            }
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
      if (!key.startsWith('@_') && key !== ':@') {
        return extractText(obj[key])
      }
    }
  }
  return ''
}

function walkXliff12(nodes: unknown[], result: ParsedSegment[]) {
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

        // Locking signals on trans-unit level
        let locked =
          attrs['@_translate'] === 'no' ||
          attrs['@_locked'] === 'yes'

        if (Array.isArray(children)) {
          for (const child of children) {
            if (typeof child !== 'object' || child === null) continue
            const childObj = child as Record<string, unknown>
            if ('source' in childObj) {
              sourceText = extractText(childObj['source'])
            }
            if ('target' in childObj) {
              // Locking signals on target state
              const targetAttrs = (childObj[':@'] as Record<string, string>) ?? {}
              const state = targetAttrs['@_state'] ?? ''
              if (state === 'final' || state === 'signed-off') locked = true
              targetText = extractText(childObj['target']) || null
            }
          }
        }

        if (sourceText.trim()) {
          result.push({
            xliff_id: attrs['@_id'] ?? null,
            source_text: sourceText,
            target_text: targetText,
            locked,
            metadata: null,
          })
        }
      } else {
        // recurse into nested elements (body, group, file, etc.)
        if (Array.isArray(obj[key])) {
          walkXliff12(obj[key] as unknown[], result)
        }
      }
    }
  }
}

export function parseXliff12(content: string): ParsedSegment[] {
  const parser = new XMLParser(parserOptions)
  const parsed = parser.parse(content) as unknown[]
  const result: ParsedSegment[] = []
  walkXliff12(parsed, result)
  return result
}
