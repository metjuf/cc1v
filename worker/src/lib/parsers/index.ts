import { ParsedSegment, parseXliff12 } from './xliff12'
import { parseXliff20 } from './xliff20'
import { parseMxliff } from './mxliff'

export type FileFormat = 'xliff' | 'mxliff'
export type { ParsedSegment }

export function detectFormat(content: string, filename: string): FileFormat {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.mxliff')) return 'mxliff'

  // XLIFF 2.0 has version="2.0" in the root element
  if (content.includes('version="2.0"') || content.includes("version='2.0'")) {
    return 'xliff'
  }

  return lower.endsWith('.mxliff') ? 'mxliff' : 'xliff'
}

export function parseFile(content: string, format: FileFormat): ParsedSegment[] {
  if (format === 'mxliff') return parseMxliff(content)

  // Differentiate XLIFF 1.2 vs 2.0
  if (content.includes('version="2.0"') || content.includes("version='2.0'")) {
    return parseXliff20(content)
  }

  return parseXliff12(content)
}
