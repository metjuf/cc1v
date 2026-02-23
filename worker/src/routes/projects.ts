import { Hono } from 'hono'
import { AppContext } from '../types'
import { isMember, isOwner, generateId } from '../lib/db'

const projects = new Hono<AppContext>()

// GET /projects — list projects where user is member
projects.get('/', async (c) => {
  const userId = c.get('userId')
  const rows = await c.env.DB.prepare(
    `SELECT p.*, pm.role,
      (SELECT COUNT(*) FROM jobs j WHERE j.project_id = p.id) as job_count,
      (SELECT COUNT(*) FROM jobs j WHERE j.project_id = p.id AND j.status = 'completed') as completed_job_count
     FROM projects p
     JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ?
     ORDER BY p.created_at DESC`
  )
    .bind(userId)
    .all()
  return c.json(rows.results)
})

// POST /projects — create project
projects.post('/', async (c) => {
  const userId = c.get('userId')
  const body = await c.req.json<{
    name: string
    description?: string
    source_language: string
    target_language: string
  }>()

  if (!body.name || !body.source_language || !body.target_language) {
    return c.json({ error: 'Missing required fields' }, 400)
  }

  const id = generateId()
  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO projects (id, name, description, source_language, target_language, owner_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(id, body.name, body.description ?? null, body.source_language, body.target_language, userId),
    c.env.DB.prepare(
      "INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'owner')"
    ).bind(id, userId),
  ])

  const project = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first()
  return c.json(project, 201)
})

// DELETE /projects/:id — delete project (owner only)
projects.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const projectId = c.req.param('id')

  if (!(await isOwner(c.env.DB, projectId, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  await c.env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(projectId).run()
  return c.json({ success: true })
})

// GET /projects/:id — get project detail
projects.get('/:id', async (c) => {
  const userId = c.get('userId')
  const projectId = c.req.param('id')

  if (!(await isMember(c.env.DB, projectId, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const project = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(projectId).first()
  if (!project) return c.json({ error: 'Not found' }, 404)
  return c.json(project)
})

// GET /projects/:id/members — list members
projects.get('/:id/members', async (c) => {
  const userId = c.get('userId')
  const projectId = c.req.param('id')

  if (!(await isMember(c.env.DB, projectId, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const rows = await c.env.DB.prepare(
    'SELECT user_id, role FROM project_members WHERE project_id = ?'
  )
    .bind(projectId)
    .all()
  return c.json(rows.results)
})

// POST /projects/:id/members — invite member by user_id
projects.post('/:id/members', async (c) => {
  const userId = c.get('userId')
  const projectId = c.req.param('id')

  if (!(await isOwner(c.env.DB, projectId, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  const body = await c.req.json<{ user_id: string; role?: string }>()
  if (!body.user_id) return c.json({ error: 'user_id required' }, 400)

  const role = body.role === 'reviewer' ? 'reviewer' : 'translator'
  await c.env.DB.prepare(
    'INSERT OR REPLACE INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)'
  )
    .bind(projectId, body.user_id, role)
    .run()

  return c.json({ success: true })
})

// DELETE /projects/:id/members/:userId — remove member
projects.delete('/:id/members/:memberId', async (c) => {
  const userId = c.get('userId')
  const projectId = c.req.param('id')
  const memberId = c.req.param('memberId')

  if (!(await isOwner(c.env.DB, projectId, userId))) {
    return c.json({ error: 'Forbidden' }, 403)
  }

  if (memberId === userId) {
    return c.json({ error: 'Cannot remove yourself' }, 400)
  }

  await c.env.DB.prepare(
    'DELETE FROM project_members WHERE project_id = ? AND user_id = ?'
  )
    .bind(projectId, memberId)
    .run()

  return c.json({ success: true })
})

export default projects
