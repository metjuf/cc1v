import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Project } from '@/types'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { ProjectForm } from '@/components/projects/ProjectForm'
import { ThemeToggle } from '@/components/ThemeToggle'
import { formatDate, progressPercent } from '@/lib/utils'

export default function Projects() {
  const { user, signOut } = useAuth()
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [error, setError] = useState('')

  async function loadProjects() {
    try {
      const data = await apiFetch<Project[]>('/projects')
      setProjects(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProjects()
  }, [])

  async function handleDelete(id: string) {
    if (!confirm('Delete this project? This action cannot be undone.')) return
    try {
      await apiFetch(`/projects/${id}`, { method: 'DELETE' })
      setProjects((prev) => prev.filter((p) => p.id !== id))
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete project')
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <h1 className="text-xl font-semibold">TMS</h1>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <span className="text-sm text-muted-foreground">{user?.email}</span>
            <button
              onClick={signOut}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-bold">Projects</h2>
          <button
            onClick={() => setShowForm(true)}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            + New project
          </button>
        </div>

        {error && <p className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-lg border bg-muted" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-lg border border-dashed p-12 text-center">
            <p className="text-muted-foreground">No projects yet.</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-3 text-sm text-primary hover:underline"
            >
              Create your first project
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                currentUserId={user?.id ?? ''}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </main>

      {showForm && (
        <ProjectForm
          onCreated={(project) => {
            setProjects((prev) => [project, ...prev])
            setShowForm(false)
          }}
          onClose={() => setShowForm(false)}
        />
      )}
    </div>
  )
}

function ProjectCard({
  project,
  currentUserId,
  onDelete,
}: {
  project: Project
  currentUserId: string
  onDelete: (id: string) => void
}) {
  const jobCount = project.job_count ?? 0
  const completedJobs = project.completed_job_count ?? 0
  const progress = progressPercent(completedJobs, jobCount)
  const isOwner = project.owner_id === currentUserId

  return (
    <div className="group relative rounded-lg border bg-card p-5 shadow-sm transition hover:shadow-md">
      <Link to={`/projects/${project.id}`} className="block">
        <div className="mb-1 flex items-center justify-between">
          <span className="rounded bg-secondary px-2 py-0.5 text-xs font-medium">
            {project.source_language.toUpperCase()} → {project.target_language.toUpperCase()}
          </span>
          <span className="text-xs text-muted-foreground">{formatDate(project.created_at)}</span>
        </div>
        <h3 className="mt-2 font-semibold leading-tight">{project.name}</h3>
        {project.description && (
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{project.description}</p>
        )}
        <div className="mt-3 space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{jobCount} {jobCount === 1 ? 'job' : 'jobs'}</span>
            <span>{progress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </Link>
      {isOwner && (
        <button
          onClick={(e) => {
            e.preventDefault()
            onDelete(project.id)
          }}
          className="absolute right-3 top-3 hidden rounded p-1 text-destructive hover:bg-destructive/10 group-hover:block"
          title="Delete project"
        >
          ✕
        </button>
      )}
    </div>
  )
}
