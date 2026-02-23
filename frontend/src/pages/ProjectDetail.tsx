import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Job, Project, ProjectMember } from '@/types'
import { apiFetch, downloadJob } from '@/lib/api'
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
  const [selectedJobIds, setSelectedJobIds] = useState<Set<string>>(new Set())
  const [dummyLoading, setDummyLoading] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [confirmedOnly, setConfirmedOnly] = useState(false)

  function toggleJob(jobId: string) {
    setSelectedJobIds((prev) => {
      const next = new Set(prev)
      next.has(jobId) ? next.delete(jobId) : next.add(jobId)
      return next
    })
  }

  function toggleAllJobs() {
    if (selectedJobIds.size === jobs.length) {
      setSelectedJobIds(new Set())
    } else {
      setSelectedJobIds(new Set(jobs.map((j) => j.id)))
    }
  }

  async function handleExport() {
    if (selectedJobIds.size === 0 || exportLoading) return
    setExportLoading(true)
    try {
      for (const jobId of selectedJobIds) {
        const job = jobs.find((j) => j.id === jobId)
        if (job) await downloadJob(jobId, job.file_name, confirmedOnly)
      }
      setSelectedJobIds(new Set())
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setExportLoading(false)
    }
  }

  async function handleDummyTranslate() {
    if (selectedJobIds.size === 0 || dummyLoading) return
    setDummyLoading(true)
    try {
      const results = await Promise.all(
        [...selectedJobIds].map((jobId) =>
          apiFetch<Job>(`/jobs/${jobId}/dummy-translate`, { method: 'POST' })
        )
      )
      setJobs((prev) =>
        prev.map((j) => {
          const updated = results.find((r) => r.id === j.id)
          return updated ?? j
        })
      )
      setSelectedJobIds(new Set())
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Dummy translate failed')
    } finally {
      setDummyLoading(false)
    }
  }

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

  const allSelected = jobs.length > 0 && selectedJobIds.size === jobs.length
  const someSelected = selectedJobIds.size > 0

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <Link to="/projects" className="text-sm text-muted-foreground hover:text-foreground">
            ← Projects
          </Link>
          <span className="text-muted-foreground">/</span>
          <h1 className="font-semibold">{project.name}</h1>
          <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium">
            {project.source_language.toUpperCase()} → {project.target_language.toUpperCase()}
          </span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8 space-y-4">

        {/* Toolbar */}
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Files</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowMembers(!showMembers)}
              className={`rounded-lg border px-3 py-1.5 text-sm transition-colors hover:bg-muted ${showMembers ? 'bg-muted' : ''}`}
            >
              Members ({members.length})
            </button>
            <button
              onClick={() => setShowUpload(!showUpload)}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              + Upload file
            </button>
          </div>
        </div>

        {/* Selection action bar */}
        {someSelected && (
          <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-2.5 shadow-sm">
            <span className="text-sm font-medium text-muted-foreground">
              {selectedJobIds.size} {selectedJobIds.size === 1 ? 'file' : 'files'} selected
            </span>
            <div className="mx-1 h-4 w-px bg-border" />
            <label className="flex cursor-pointer items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              <input
                type="checkbox"
                checked={confirmedOnly}
                onChange={(e) => setConfirmedOnly(e.target.checked)}
                className="cursor-pointer"
              />
              Confirmed only
            </label>
            <div className="flex-1" />
            <button
              onClick={handleExport}
              disabled={exportLoading}
              className="rounded-md border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
            >
              {exportLoading ? 'Downloading…' : '↓ Download'}
            </button>
            <button
              onClick={handleDummyTranslate}
              disabled={dummyLoading}
              className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-sm font-medium text-amber-600 transition-colors hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-400"
            >
              {dummyLoading ? 'Translating…' : 'Dummy translate'}
            </button>
            <button
              onClick={() => setSelectedJobIds(new Set())}
              className="rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Clear selection"
            >
              ✕
            </button>
          </div>
        )}

        {/* Panels */}
        {showUpload && (
          <JobUpload
            projectId={project.id}
            onUploaded={(job) => {
              setJobs((prev) => [job, ...prev])
              setShowUpload(false)
            }}
          />
        )}

        {showMembers && (
          <div className="rounded-xl border bg-card p-4">
            <MemberList
              projectId={project.id}
              members={members}
              onUpdate={() => apiFetch<ProjectMember[]>(`/projects/${id}/members`).then(setMembers)}
            />
          </div>
        )}

        {/* Files table */}
        {jobs.length === 0 ? (
          <div className="rounded-xl border border-dashed p-12 text-center">
            <p className="text-muted-foreground">No files yet.</p>
            <button onClick={() => setShowUpload(true)} className="mt-2 text-sm text-primary hover:underline">
              Upload first file
            </button>
          </div>
        ) : (
          <div className="rounded-xl border overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="w-10 px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAllJobs}
                      className="cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">File</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Progress</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Uploaded</th>
                  <th className="w-8 px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {jobs.map((job) => (
                  <JobRow
                    key={job.id}
                    job={job}
                    isOwner={isOwner}
                    onDelete={handleDeleteJob}
                    selected={selectedJobIds.has(job.id)}
                    onToggle={toggleJob}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  )
}

const STATUS_CONFIG = {
  new: { label: 'New', cls: 'text-muted-foreground' },
  in_progress: { label: 'In progress', cls: 'text-blue-500 dark:text-blue-400' },
  completed: { label: 'Completed', cls: 'text-green-600 dark:text-green-400' },
}

function JobRow({
  job,
  isOwner,
  onDelete,
  selected,
  onToggle,
}: {
  job: Job
  isOwner: boolean
  onDelete: (id: string) => void
  selected: boolean
  onToggle: (id: string) => void
}) {
  const progress = progressPercent(job.translated_count, job.segment_count)
  const { label: statusLabel, cls: statusCls } = STATUS_CONFIG[job.status]

  return (
    <tr className={`group transition-colors ${selected ? 'bg-primary/5' : 'hover:bg-muted/30'}`}>
      <td className="px-4 py-3 text-center">
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggle(job.id)}
          onClick={(e) => e.stopPropagation()}
          className="cursor-pointer"
        />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <Link
            to={`/projects/${job.project_id}/jobs/${job.id}`}
            className="font-medium hover:underline"
          >
            {job.file_name}
          </Link>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {job.file_format}
          </span>
        </div>
      </td>
      <td className="px-4 py-3">
        <span className={`text-xs font-medium ${statusCls}`}>
          {statusLabel}
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="h-1 w-28 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all ${progress === 100 ? 'bg-green-500' : 'bg-primary'}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="tabular-nums text-xs text-muted-foreground">
            {job.translated_count}/{job.segment_count}
          </span>
        </div>
      </td>
      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(job.created_at)}</td>
      <td className="px-4 py-3 text-right">
        {isOwner && (
          <button
            onClick={() => onDelete(job.id)}
            title="Delete file"
            className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4h6v2" />
            </svg>
          </button>
        )}
      </td>
    </tr>
  )
}
