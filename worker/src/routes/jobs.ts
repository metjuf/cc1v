import { Hono } from 'hono'
import { AppContext } from '../types'
import { isMember, isOwner, generateId } from '../lib/db'
import { parseFile } from '../lib/parsers'

const jobs = new Hono<AppContext>()

// GET /projects/:projectId/jobs
jobs.get('/projects/:projectId/jobs', async (c) => {
  const userId = c.get('userId')
  const projectId = c.req.param('projectId')

  if (!(await isMember(c.env.DB, projectId, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const rows = await c.env.DB.prepare(
    'SELECT * FROM jobs WHERE project_id = ? ORDER BY created_at DESC'
  )
    .bind(projectId)
    .all()

  return c.json(rows.results)
})

// POST /projects/:projectId/jobs — upload file
jobs.post('/projects/:projectId/jobs', async (c) => {
  const userId = c.get('userId')
  const projectId = c.req.param('projectId')

  if (!(await isMember(c.env.DB, projectId, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const formData = await c.req.formData()
  const file = formData.get('file') as File | null

  if (!file) return c.json({ error: 'No file provided' }, 400)

  const filename = file.name.toLowerCase()
  if (!filename.endsWith('.xliff') && !filename.endsWith('.mxliff')) {
    return c.json({ error: 'Only .xliff and .mxliff files are supported' }, 400)
  }

  const format = filename.endsWith('.mxliff') ? 'mxliff' : 'xliff'
  const content = await file.text()

  // Upload to R2
  const jobId = generateId()
  const r2Key = `jobs/${projectId}/${jobId}/${file.name}`

  await c.env.R2.put(r2Key, content, {
    httpMetadata: { contentType: 'application/xml' },
  })

  // Parse segments
  const segments = parseFile(content, format)

  if (segments.length === 0) {
    await c.env.R2.delete(r2Key)
    return c.json({ error: 'No translatable segments found in file' }, 400)
  }

  // Insert job
  await c.env.DB.prepare(
    `INSERT INTO jobs (id, project_id, file_name, file_format, r2_key, status, segment_count, translated_count)
     VALUES (?, ?, ?, ?, ?, 'new', ?, 0)`
  )
    .bind(jobId, projectId, file.name, format, r2Key, segments.length)
    .run()

  // Insert segments in batches of 100 (D1 batch limit)
  const BATCH_SIZE = 100
  for (let i = 0; i < segments.length; i += BATCH_SIZE) {
    const batch = segments.slice(i, i + BATCH_SIZE)
    const statements = batch.map((seg, batchIdx) => {
      const segId = generateId()
      const segIndex = i + batchIdx
      const initialStatus = seg.locked
        ? 'locked'
        : seg.target_text?.trim()
          ? 'draft'
          : 'untranslated'
      return c.env.DB.prepare(
        `INSERT INTO segments (id, job_id, segment_index, source_text, target_text, status, xliff_id, metadata)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        segId,
        jobId,
        segIndex,
        seg.source_text,
        seg.target_text ?? null,
        initialStatus,
        seg.xliff_id ?? null,
        seg.metadata ? JSON.stringify(seg.metadata) : null
      )
    })
    await c.env.DB.batch(statements)
  }

  // Update translated_count (locked + draft segments count as translated)
  const translatedCount = segments.filter((s) => s.locked || s.target_text?.trim()).length
  if (translatedCount > 0) {
    await c.env.DB.prepare(
      `UPDATE jobs SET translated_count = ?,
        status = CASE WHEN ? = segment_count THEN 'completed' ELSE 'in_progress' END
       WHERE id = ?`
    )
      .bind(translatedCount, translatedCount, jobId)
      .run()
  }

  const job = await c.env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first()
  return c.json(job, 201)
})

// POST /jobs/:id/dummy-translate
jobs.post('/jobs/:id/dummy-translate', async (c) => {
  const userId = c.get('userId')
  const jobId = c.req.param('id')

  const job = await c.env.DB.prepare(
    'SELECT j.*, p.owner_id FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.id = ?'
  )
    .bind(jobId)
    .first<{ id: string; project_id: string; segment_count: number }>()

  if (!job) return c.json({ error: 'Not found' }, 404)
  if (!(await isMember(c.env.DB, job.project_id, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  // Set target_text = '[' + source_text + ']' for all segments in one query
  await c.env.DB.prepare(
    `UPDATE segments SET target_text = '[' || source_text || ']', status = 'draft' WHERE job_id = ?`
  )
    .bind(jobId)
    .run()

  // Update job counts and status
  await c.env.DB.prepare(
    `UPDATE jobs SET translated_count = segment_count, status = 'in_progress' WHERE id = ?`
  )
    .bind(jobId)
    .run()

  const updated = await c.env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first()
  return c.json(updated)
})

// DELETE /jobs/:id
jobs.delete('/jobs/:id', async (c) => {
  const userId = c.get('userId')
  const jobId = c.req.param('id')

  const job = await c.env.DB.prepare(
    'SELECT j.*, p.owner_id FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.id = ?'
  )
    .bind(jobId)
    .first<{ r2_key: string; project_id: string; owner_id: string }>()

  if (!job) return c.json({ error: 'Not found' }, 404)
  if (!(await isMember(c.env.DB, job.project_id, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  // Only owner can delete jobs
  if (!(await isOwner(c.env.DB, job.project_id, userId))) {
    return c.json({ error: 'Only project owner can delete jobs' }, 403)
  }

  await Promise.all([
    c.env.R2.delete(job.r2_key),
    c.env.DB.prepare('DELETE FROM jobs WHERE id = ?').bind(jobId).run(),
  ])

  return c.json({ success: true })
})

export default jobs
