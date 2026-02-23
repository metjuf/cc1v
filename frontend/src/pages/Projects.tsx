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
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            + New project
          </button>
        </div>

        {error && (
          <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-400">
            {error}
          </p>
        )}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-xl border bg-muted" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed p-16 text-center">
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
    <div className="group flex flex-col rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md">
      {/* Header row — badge | spacer | date | delete */}
      <div className="flex items-center gap-2 px-5 pt-4">
        <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-semibold">
          {project.source_language.toUpperCase()} → {project.target_language.toUpperCase()}
        </span>
        <span className="flex-1" />
        <span className="text-xs text-muted-foreground">{formatDate(project.created_at)}</span>
        {isOwner && (
          <button
            onClick={() => onDelete(project.id)}
            title="Delete project"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
          >
            ✕
          </button>
        )}
      </div>

      {/* Clickable body */}
      <Link to={`/projects/${project.id}`} className="flex flex-1 flex-col px-5 pb-5 pt-2">
        <h3 className="font-semibold leading-snug">{project.name}</h3>
        {project.description && (
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{project.description}</p>
        )}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{jobCount} {jobCount === 1 ? 'file' : 'files'}</span>
            <span className="font-medium tabular-nums">{progress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </Link>
    </div>
  )
}
