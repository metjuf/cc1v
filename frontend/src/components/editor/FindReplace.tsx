import { useState } from 'react'
import { Segment } from '@/types'
import { apiFetch } from '@/lib/api'

interface Props {
  segments: Segment[]
  onUpdate: (id: string, targetText: string) => void
  onClose: () => void
}

export function FindReplace({ segments, onUpdate, onClose }: Props) {
  const [searchIn, setSearchIn] = useState<'source' | 'target'>('target')
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [replaced, setReplaced] = useState<number | null>(null)

  function matches(text: string | null): boolean {
    if (!text || !query) return false
    return caseSensitive ? text.includes(query) : text.toLowerCase().includes(query.toLowerCase())
  }

  const matchingSegments = segments.filter((s) =>
    searchIn === 'source' ? matches(s.source_text) : matches(s.target_text)
  )

  async function handleReplaceAll() {
    if (!query || replacing) return
    setReplacing(true)
    setReplaced(null)

    let count = 0
    for (const seg of matchingSegments) {
      if (searchIn === 'target' && seg.target_text !== null) {
        const newText = caseSensitive
          ? seg.target_text.replaceAll(query, replacement)
          : seg.target_text.replace(new RegExp(escapeRegex(query), 'gi'), replacement)

        try {
          await apiFetch(`/segments/${seg.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ target_text: newText }),
          })
          onUpdate(seg.id, newText)
          count++
        } catch {
          // continue with others
        }
      }
    }

    setReplaced(count)
    setReplacing(false)
  }

  function escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  function highlight(text: string | null): string {
    if (!text || !query) return text ?? ''
    const flags = caseSensitive ? 'g' : 'gi'
    return text.replace(new RegExp(`(${escapeRegex(query)})`, flags), '<mark>$1</mark>')
  }

  return (
    <div className="rounded-lg border bg-card p-4 shadow-md">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium text-sm">Find & Replace</h3>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground">✕</button>
      </div>

      <div className="space-y-3">
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-xs text-muted-foreground">Search in</label>
            <select
              value={searchIn}
              onChange={(e) => setSearchIn(e.target.value as 'source' | 'target')}
              className="w-full rounded border bg-background px-2 py-1.5 text-sm"
            >
              <option value="source">Source</option>
              <option value="target">Target</option>
            </select>
          </div>
          <label className="flex items-center gap-1 self-end pb-1 text-xs">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
            />
            Case sensitive
          </label>
        </div>

        <div>
          <label className="mb-1 block text-xs text-muted-foreground">Find</label>
          <input
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setReplaced(null) }}
            className="w-full rounded border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="Search text..."
          />
        </div>

        {searchIn === 'target' && (
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Replace with</label>
            <input
              type="text"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              className="w-full rounded border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="Replacement text..."
            />
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {query ? `${matchingSegments.length} matches` : 'Enter search text'}
          </span>
          {searchIn === 'target' && (
            <button
              onClick={handleReplaceAll}
              disabled={!query || replacing || matchingSegments.length === 0}
              className="rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {replacing ? 'Replacing...' : 'Replace All'}
            </button>
          )}
        </div>

        {replaced !== null && (
          <p className="text-xs text-green-600">{replaced} segments replaced.</p>
        )}
      </div>

      {query && matchingSegments.length > 0 && (
        <div className="mt-3 max-h-40 overflow-y-auto space-y-1 border-t pt-3">
          {matchingSegments.slice(0, 20).map((seg) => (
            <div key={seg.id} className="text-xs text-muted-foreground">
              <span
                dangerouslySetInnerHTML={{
                  __html: highlight(searchIn === 'source' ? seg.source_text : seg.target_text),
                }}
              />
            </div>
          ))}
          {matchingSegments.length > 20 && (
            <p className="text-xs text-muted-foreground">+{matchingSegments.length - 20} more</p>
          )}
        </div>
      )}
    </div>
  )
}
