import { Hono } from 'hono'
import { AppContext } from '../types'
import { isMember } from '../lib/db'

const segments = new Hono<AppContext>()

// GET /jobs/:jobId/segments?page=1&limit=100
segments.get('/jobs/:jobId/segments', async (c) => {
  const userId = c.get('userId')
  const jobId = c.req.param('jobId')

  // Verify job exists and user has access
  const job = await c.env.DB.prepare(
    'SELECT j.*, p.id as project_id FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.id = ?'
  )
    .bind(jobId)
    .first<{ project_id: string }>()

  if (!job) return c.json({ error: 'Not found' }, 404)
  if (!(await isMember(c.env.DB, job.project_id, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const page = parseInt(c.req.query('page') ?? '1')
  const limit = parseInt(c.req.query('limit') ?? '100')
  const offset = (page - 1) * limit

  const [rowsResult, countResult] = await Promise.all([
    c.env.DB.prepare(
      'SELECT * FROM segments WHERE job_id = ? ORDER BY segment_index ASC LIMIT ? OFFSET ?'
    )
      .bind(jobId, limit, offset)
      .all(),
    c.env.DB.prepare('SELECT COUNT(*) as total FROM segments WHERE job_id = ?')
      .bind(jobId)
      .first<{ total: number }>(),
  ])

  return c.json({
    segments: rowsResult.results,
    total: countResult?.total ?? 0,
    page,
    limit,
  })
})

// PATCH /segments/:id — update segment
segments.patch('/segments/:id', async (c) => {
  const userId = c.get('userId')
  const segmentId = c.req.param('id')

  // Verify segment exists and user has access
  const segment = await c.env.DB.prepare(
    `SELECT s.*, j.project_id FROM segments s
     JOIN jobs j ON j.id = s.job_id
     WHERE s.id = ?`
  )
    .bind(segmentId)
    .first<{ project_id: string; status: string; job_id: string }>()

  if (!segment) return c.json({ error: 'Not found' }, 404)
  if (!(await isMember(c.env.DB, segment.project_id, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }
  const body = await c.req.json<{ target_text?: string; status?: string }>()

  // Locked segments can only be unlocked by explicitly passing a non-locked status
  if (segment.status === 'locked') {
    const allowedUnlock = body.status && body.status !== 'locked'
    if (!allowedUnlock) {
      return c.json({ error: 'Segment is locked' }, 400)
    }
  }

  let newStatus = segment.status
  if (body.status && ['untranslated', 'draft', 'confirmed', 'locked'].includes(body.status)) {
    newStatus = body.status
  } else if (body.target_text !== undefined) {
    newStatus = body.target_text.trim() ? 'draft' : 'untranslated'
  }

  await c.env.DB.prepare(
    `UPDATE segments SET target_text = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
  )
    .bind(body.target_text ?? null, newStatus, segmentId)
    .run()

  // Update job translated_count
  await c.env.DB.prepare(
    `UPDATE jobs SET
      translated_count = (SELECT COUNT(*) FROM segments WHERE job_id = ? AND status IN ('draft','confirmed','locked')),
      status = CASE
        WHEN (SELECT COUNT(*) FROM segments WHERE job_id = ? AND status NOT IN ('confirmed','locked')) = 0 THEN 'completed'
        WHEN (SELECT COUNT(*) FROM segments WHERE job_id = ? AND status != 'untranslated') > 0 THEN 'in_progress'
        ELSE 'new'
      END,
      updated_at = datetime('now')
    WHERE id = ?`
  )
    .bind(segment.job_id, segment.job_id, segment.job_id, segment.job_id)
    .run()

  const updated = await c.env.DB.prepare('SELECT * FROM segments WHERE id = ?')
    .bind(segmentId)
    .first()

  return c.json(updated)
})

export default segments
