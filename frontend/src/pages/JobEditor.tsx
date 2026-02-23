import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Job, Segment, SegmentsResponse } from '@/types'
import { apiFetch } from '@/lib/api'
import { SegmentRow } from '@/components/editor/SegmentRow'
import { SegmentSidebar } from '@/components/editor/SegmentSidebar'
import { FilterBar } from '@/components/editor/FilterBar'
import { FindReplace } from '@/components/editor/FindReplace'
import { ExportButton } from '@/components/editor/ExportButton'
import { ThemeToggle } from '@/components/ThemeToggle'
import { progressPercent } from '@/lib/utils'

type StatusFilter = 'all' | 'untranslated' | 'draft' | 'confirmed' | 'locked'

const PAGE_SIZE = 100

export default function JobEditor() {
  const { id: projectId, jobId } = useParams<{ id: string; jobId: string }>()
  const [job, setJob] = useState<Job | null>(null)
  const [segments, setSegments] = useState<Segment[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [showFindReplace, setShowFindReplace] = useState(false)
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null)

  const totalPages = Math.ceil(total / PAGE_SIZE)

  async function loadJob() {
    if (!projectId || !jobId) return
    try {
      const [jobs, segsData] = await Promise.all([
        apiFetch<Job[]>(`/projects/${projectId}/jobs`),
        apiFetch<SegmentsResponse>(`/jobs/${jobId}/segments?page=${page}&limit=${PAGE_SIZE}`),
      ])
      const j = jobs.find((job) => job.id === jobId)
      if (!j) throw new Error('Job not found')
      setJob(j)
      setSegments(segsData.segments)
      setTotal(segsData.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadJob()
  }, [jobId, page])

  // Ctrl+H shortcut
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.ctrlKey && e.key === 'h') {
        e.preventDefault()
        setShowFindReplace((v) => !v)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  function handleSegmentUpdate(id: string, data: Partial<Segment>) {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...data } : s)))
    setJob((prev) => {
      if (!prev) return prev
      const updated = segments.map((s) => (s.id === id ? { ...s, ...data } : s))
      const translatedCount = updated.filter((s) =>
        ['draft', 'confirmed', 'locked'].includes(s.status)
      ).length
      return { ...prev, translated_count: translatedCount }
    })
  }

  function handleFindReplaceUpdate(id: string, targetText: string) {
    handleSegmentUpdate(id, { target_text: targetText, status: targetText.trim() ? 'draft' : 'untranslated' })
  }

  const filteredSegments = filter === 'all' ? segments : segments.filter((s) => s.status === filter)
  const activeSegment = segments.find((s) => s.id === activeSegmentId) ?? null

  if (loading) {
    return <div className="flex h-screen items-center justify-center text-muted-foreground">Loading...</div>
  }
  if (error || !job) {
    return <div className="flex h-screen items-center justify-center text-destructive">{error || 'Job not found'}</div>
  }

  const progress = progressPercent(job.translated_count, job.segment_count)

  return (
    <div className="flex h-screen flex-col bg-background">
      {/* Header */}
      <header className="flex-none border-b bg-card px-4 py-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Link to={`/projects/${projectId}`} className="text-sm text-muted-foreground hover:text-foreground">
            ← {job.file_name}
          </Link>
          <div className="flex items-center gap-2 ml-auto">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
              </div>
              <span>{job.translated_count}/{job.segment_count} ({progress}%)</span>
            </div>
            <ThemeToggle />
            <button
              onClick={() => setShowFindReplace((v) => !v)}
              className="rounded border px-2.5 py-1.5 text-xs hover:bg-muted"
              title="Find & Replace (Ctrl+H)"
            >
              Find & Replace
            </button>
            <ExportButton jobId={job.id} fileName={job.file_name} />
          </div>
        </div>

        <div className="mt-2">
          <FilterBar
            filter={filter}
            onFilterChange={setFilter}
            total={segments.length}
            visible={filteredSegments.length}
            segments={segments}
          />
        </div>
      </header>

      {/* Find & Replace panel */}
      {showFindReplace && (
        <div className="flex-none border-b bg-card px-4 py-3">
          <FindReplace
            segments={segments}
            onUpdate={handleFindReplaceUpdate}
            onClose={() => setShowFindReplace(false)}
          />
        </div>
      )}

      {/* Main content: table + sidebar */}
      <div className="flex flex-1 overflow-hidden">
        {/* Segments table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-muted/90 backdrop-blur-sm z-10">
              <tr>
                <th className="w-10 px-3 py-2 text-right text-xs font-medium text-muted-foreground">#</th>
                <th className="w-2"></th>
                <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground w-[45%]">Source</th>
                <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground w-[45%]">Target</th>
                <th className="w-36"></th>
              </tr>
            </thead>
            <tbody>
              {filteredSegments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-muted-foreground">
                    {filter === 'all' ? 'No segments' : `No segments with status "${filter}"`}
                  </td>
                </tr>
              ) : (
                filteredSegments.map((seg) => (
                  <SegmentRow
                    key={seg.id}
                    segment={seg}
                    onUpdate={handleSegmentUpdate}
                    isActive={activeSegmentId === seg.id}
                    onActivate={() => setActiveSegmentId(seg.id)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Sidebar */}
        <aside className="w-72 flex-none border-l bg-card overflow-y-auto">
          <SegmentSidebar segment={activeSegment} />
        </aside>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <footer className="flex-none border-t bg-card px-4 py-2 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Page {page} of {totalPages} · {total} segments total
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="rounded border px-3 py-1 text-xs hover:bg-muted disabled:opacity-50"
            >
              ← Previous
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="rounded border px-3 py-1 text-xs hover:bg-muted disabled:opacity-50"
            >
              Next →
            </button>
          </div>
        </footer>
      )}
    </div>
  )
}
