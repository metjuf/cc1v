import { useState } from 'react'
import { authFetch } from '@/lib/api'

interface Props {
  jobId: string
  fileName: string
}

export function ExportButton({ jobId, fileName }: Props) {
  const [confirmedOnly, setConfirmedOnly] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleExport() {
    setError('')
    setLoading(true)
    try {
      const res = await authFetch(`/jobs/${jobId}/export?confirmed_only=${confirmedOnly}`)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-3">
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          checked={confirmedOnly}
          onChange={(e) => setConfirmedOnly(e.target.checked)}
        />
        Confirmed only
      </label>
      <button
        onClick={handleExport}
        disabled={loading}
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        {loading ? 'Exporting...' : 'Export file'}
      </button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  )
}
