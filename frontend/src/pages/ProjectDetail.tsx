import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Job, Project, ProjectMember } from '@/types'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { JobUpload } from '@/components/jobs/JobUpload'
import { MemberList } from '@/components/projects/MemberList'
import { ThemeToggle } from '@/components/ThemeToggle'
import { formatDate, progressPercent } from '@/lib/utils'

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const [project, setProject] = useState<Project | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [members, setMembers] = useState<ProjectMember[]>([])
  const [loading, setLoading] = useState(true)
  const [showUpload, setShowUpload] = useState(false)
  const [showMembers, setShowMembers] = useState(false)
  const [error, setError] = useState('')

  const isOwner = project?.owner_id === user?.id

  async function loadAll() {
    if (!id) return
    try {
      const [proj, jobList, memberList] = await Promise.all([
        apiFetch<Project>(`/projects/${id}`),
        apiFetch<Job[]>(`/projects/${id}/jobs`),
        apiFetch<ProjectMember[]>(`/projects/${id}/members`),
      ])
      setProject(proj)
      setJobs(jobList)
      setMembers(memberList)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [id])

  async function handleDeleteJob(jobId: string) {
    if (!confirm('Delete this job and all its segments?')) return
    try {
      await apiFetch(`/jobs/${jobId}`, { method: 'DELETE' })
      setJobs((prev) => prev.filter((j) => j.id !== jobId))
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete job')
    }
  }

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-destructive">{error || 'Project not found'}</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <Link to="/projects" className="text-sm text-muted-foreground hover:text-foreground">
            ← Projects
          </Link>
          <span className="text-muted-foreground">/</span>
          <h1 className="font-semibold">{project.name}</h1>
          <span className="rounded bg-secondary px-2 py-0.5 text-xs">
            {project.source_language.toUpperCase()} → {project.target_language.toUpperCase()}
          </span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8 space-y-6">
        <div>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold">Files</h2>
            <div className="flex gap-2">
              <button
                onClick={() => setShowMembers(!showMembers)}
                className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
              >
                Members ({members.length})
              </button>
              <button
                onClick={() => setShowUpload(!showUpload)}
                className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                + Upload file
              </button>
            </div>
          </div>

          {showUpload && (
            <div className="mb-4">
              <JobUpload
                projectId={project.id}
                onUploaded={(job) => {
                  setJobs((prev) => [job, ...prev])
                  setShowUpload(false)
                }}
              />
            </div>
          )}

          {showMembers && (
            <div className="mb-4 rounded-lg border bg-card p-4">
              <MemberList
                projectId={project.id}
                members={members}
                onUpdate={() => apiFetch<ProjectMember[]>(`/projects/${id}/members`).then(setMembers)}
              />
            </div>
          )}

          {jobs.length === 0 ? (
            <div className="rounded-lg border border-dashed p-10 text-center">
              <p className="text-muted-foreground">No files yet.</p>
              <button onClick={() => setShowUpload(true)} className="mt-2 text-sm text-primary hover:underline">
                Upload first file
              </button>
            </div>
          ) : (
            <div className="rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-left font-medium">File</th>
                    <th className="px-4 py-3 text-left font-medium">Format</th>
                    <th className="px-4 py-3 text-left font-medium">Status</th>
                    <th className="px-4 py-3 text-left font-medium">Progress</th>
                    <th className="px-4 py-3 text-left font-medium">Uploaded</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {jobs.map((job) => (
                    <JobRow key={job.id} job={job} isOwner={isOwner} onDelete={handleDeleteJob} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

function JobRow({ job, isOwner, onDelete }: { job: Job; isOwner: boolean; onDelete: (id: string) => void }) {
  const progress = progressPercent(job.translated_count, job.segment_count)
  const statusColors = {
    new: 'bg-secondary text-secondary-foreground',
    in_progress: 'bg-blue-100 text-blue-700',
    completed: 'bg-green-100 text-green-700',
  }
  const statusLabels = { new: 'New', in_progress: 'In progress', completed: 'Completed' }

  return (
    <tr className="hover:bg-muted/30">
      <td className="px-4 py-3">
        <Link
          to={`/projects/${job.project_id}/jobs/${job.id}`}
          className="font-medium text-primary hover:underline"
        >
          {job.file_name}
        </Link>
      </td>
      <td className="px-4 py-3 uppercase text-muted-foreground">{job.file_format}</td>
      <td className="px-4 py-3">
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusColors[job.status]}`}>
          {statusLabels[job.status]}
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
          <span className="text-xs text-muted-foreground">
            {job.translated_count}/{job.segment_count}
          </span>
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground">{formatDate(job.created_at)}</td>
      <td className="px-4 py-3 text-right">
        {isOwner && (
          <button
            onClick={() => onDelete(job.id)}
            className="text-xs text-destructive hover:underline"
          >
            Delete
          </button>
        )}
      </td>
    </tr>
  )
}
