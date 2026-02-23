import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { AppContext } from './types'
import { authMiddleware } from './middleware/auth'
import projects from './routes/projects'
import jobs from './routes/jobs'
import segments from './routes/segments'
import exportRouter from './routes/export'

const app = new Hono<AppContext>()

// CORS
app.use('*', async (c, next) => {
  const allowedOrigin = c.env.ALLOWED_ORIGIN ?? 'http://localhost:5173'
  return cors({
    origin: allowedOrigin,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
  })(c, next)
})

// Health check (no auth)
app.get('/health', (c) => c.json({ status: 'ok' }))


// Auth middleware for all protected routes
app.use('/projects/*', authMiddleware)
app.use('/jobs/*', authMiddleware)
app.use('/segments/*', authMiddleware)

// Routes
app.route('/projects', projects)
app.route('/', jobs)
app.route('/', segments)
app.route('/', exportRouter)

export default app
