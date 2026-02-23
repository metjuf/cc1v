import { Hono } from 'hono'
import { XMLParser, XMLBuilder } from 'fast-xml-parser'
import { AppContext } from '../types'
import { isMember } from '../lib/db'

const exportRouter = new Hono<AppContext>()

const parserOptions = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  preserveOrder: true,
  trimValues: false,
}

const builderOptions = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  preserveOrder: true,
  format: true,
  suppressEmptyNode: false,
}

interface SegmentRow {
  xliff_id: string | null
  segment_index: number
  target_text: string | null
  status: string
}

function injectTranslations(
  nodes: unknown[],
  translationMap: Map<string, string>,
  indexMap: Map<number, string>,
  segmentIndex: { value: number },
  format: string
): void {
  if (!Array.isArray(nodes)) return

  for (const node of nodes) {
    if (typeof node !== 'object' || node === null) continue
    const obj = node as Record<string, unknown>

    for (const key of Object.keys(obj)) {
      if (key === ':@' || key === '#text') continue

      const tagName = key.includes(':') ? key.split(':').pop()! : key
      const isTransUnit = tagName === 'trans-unit'
      const isSegment = tagName === 'segment' && format !== 'xliff12'

      if (isTransUnit || isSegment) {
        const attrs = (obj[':@'] as Record<string, string>) ?? {}
        const unitId = attrs['@_id']
        const children = obj[key] as unknown[]

        // Determine translation
        let translation: string | undefined
        if (unitId && translationMap.has(unitId)) {
          translation = translationMap.get(unitId)
        } else {
          translation = indexMap.get(segmentIndex.value)
          segmentIndex.value++
        }

        if (translation !== undefined && Array.isArray(children)) {
          let hasTarget = false
          for (const child of children) {
            if (typeof child !== 'object' || child === null) continue
            const childObj = child as Record<string, unknown>
            if ('target' in childObj) {
              hasTarget = true
              // Replace target content
              ;(childObj as Record<string, unknown>)['target'] = [{ '#text': translation }]
            }
          }
          // Insert <target> after <source> if not present
          if (!hasTarget) {
            const sourceIdx = children.findIndex(
              (c) =>
                typeof c === 'object' &&
                c !== null &&
                'source' in (c as Record<string, unknown>)
            )
            const targetNode = { target: [{ '#text': translation }] }
            if (sourceIdx !== -1) {
              children.splice(sourceIdx + 1, 0, targetNode)
            } else {
              children.push(targetNode)
            }
          }
        }
      }

      if (Array.isArray(obj[key])) {
        injectTranslations(
          obj[key] as unknown[],
          translationMap,
          indexMap,
          segmentIndex,
          format
        )
      }
    }
  }
}

// GET /jobs/:id/export?confirmed_only=false
exportRouter.get('/jobs/:id/export', async (c) => {
  const userId = c.get('userId')
  const jobId = c.req.param('id')
  const confirmedOnly = c.req.query('confirmed_only') === 'true'

  const job = await c.env.DB.prepare('SELECT * FROM jobs WHERE id = ?')
    .bind(jobId)
    .first<{ project_id: string; r2_key: string; file_name: string; file_format: string }>()

  if (!job) return c.json({ error: 'Not found' }, 404)
  if (!(await isMember(c.env.DB, job.project_id, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  // Fetch original file from R2
  const r2Object = await c.env.R2.get(job.r2_key)
  if (!r2Object) return c.json({ error: 'Original file not found in storage' }, 404)

  const originalContent = await r2Object.text()

  // Fetch translated segments
  const statusFilter = confirmedOnly
    ? "AND status IN ('confirmed', 'locked')"
    : "AND status IN ('draft', 'confirmed', 'locked')"

  const segRows = await c.env.DB.prepare(
    `SELECT xliff_id, segment_index, target_text, status FROM segments WHERE job_id = ? ${statusFilter} ORDER BY segment_index ASC`
  )
    .bind(jobId)
    .all<SegmentRow>()

  // Build lookup maps
  const translationMap = new Map<string, string>()
  const indexMap = new Map<number, string>()

  for (const seg of segRows.results) {
    if (seg.target_text) {
      if (seg.xliff_id) translationMap.set(seg.xliff_id, seg.target_text)
      indexMap.set(seg.segment_index, seg.target_text)
    }
  }

  // Parse, inject, rebuild
  const parser = new XMLParser(parserOptions)
  const parsed = parser.parse(originalContent) as unknown[]

  injectTranslations(parsed, translationMap, indexMap, { value: 0 }, job.file_format)

  const builder = new XMLBuilder(builderOptions)
  const exportedContent = builder.build(parsed) as string

  const filename = job.file_name
  return new Response(exportedContent, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
})

export default exportRouter
