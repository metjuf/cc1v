import { useEffect, useRef, useState } from 'react'
import { Segment } from '@/types'
import { apiFetch } from '@/lib/api'
import { cn } from '@/lib/utils'

interface Props {
  segment: Segment
  onUpdate: (id: string, data: Partial<Segment>) => void
  isActive: boolean
  onActivate: () => void
  highlightQuery?: string
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const STATUS_COLORS: Record<Segment['status'], string> = {
  untranslated: 'bg-background',
  draft: 'bg-yellow-50 dark:bg-yellow-950/30',
  confirmed: 'bg-green-50 dark:bg-green-950/30',
  locked: 'bg-gray-50 dark:bg-gray-800/40',
}

export function SegmentRow({ segment, onUpdate, isActive, onActivate, highlightQuery }: Props) {
  const [localTarget, setLocalTarget] = useState(segment.target_text ?? '')
  const [editing, setEditing] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const isLocked = segment.status === 'locked'

  // Sync with external updates (e.g. Find & Replace) only when not actively editing
  useEffect(() => {
    if (!editing) {
      setLocalTarget(segment.target_text ?? '')
    }
  }, [segment.target_text, editing])

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`
    }
  }, [localTarget, editing])

  async function save(text: string, confirm = false) {
    if (text === (segment.target_text ?? '') && !confirm) return

    setSaveState('saving')
    try {
      const status = confirm ? 'confirmed' : text.trim() ? 'draft' : 'untranslated'
      const updated = await apiFetch<Segment>(`/segments/${segment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ target_text: text, status }),
      })
      onUpdate(segment.id, { target_text: updated.target_text, status: updated.status })
      setSaveState('saved')
      setTimeout(() => setSaveState('idle'), 1500)
    } catch {
      setSaveState('error')
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Tab') {
      e.preventDefault()
      save(localTarget)
      // Tab navigation handled by parent via onActivate focus order
    }
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault()
      save(localTarget, true)
      setEditing(false)
      textareaRef.current?.blur()
    }
  }

  function highlight(text: string): React.ReactNode {
    if (!highlightQuery) return text
    const parts = text.split(new RegExp(`(${highlightQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
    return parts.map((part, i) =>
      part.toLowerCase() === highlightQuery.toLowerCase() ? (
        <mark key={i} className="bg-yellow-200 dark:bg-yellow-700 dark:text-foreground">{part}</mark>
      ) : (
        part
      )
    )
  }

  const borderClass = {
    idle: '',
    saving: 'ring-1 ring-yellow-400',
    saved: 'ring-1 ring-green-400',
    error: 'ring-1 ring-red-400',
  }[saveState]

  return (
    <tr
      className={cn('group border-b', STATUS_COLORS[segment.status], isActive ? 'ring-inset ring-1 ring-primary/30' : '')}
      onClick={onActivate}
    >
      {/* Index */}
      <td className="w-10 px-3 py-2 text-right text-xs text-muted-foreground align-top">
        {segment.segment_index + 1}
      </td>

      {/* Status indicator */}
      <td className="w-2 px-0 py-2 align-top">
        <div className={cn('mt-1 h-full w-1 rounded-full', {
          'bg-muted': segment.status === 'untranslated',
          'bg-yellow-400': segment.status === 'draft',
          'bg-green-500': segment.status === 'confirmed',
          'bg-gray-400': segment.status === 'locked',
        })} />
      </td>

      {/* Source */}
      <td className="px-3 py-2 align-top text-sm leading-relaxed text-foreground w-1/2">
        {highlight(segment.source_text)}
      </td>

      {/* Target */}
      <td className={cn('px-3 py-2 align-top w-1/2', borderClass)}>
        {isLocked ? (
          <span className="text-sm leading-relaxed text-muted-foreground">{segment.target_text ?? ''}</span>
        ) : editing ? (
          <textarea
            ref={textareaRef}
            value={localTarget}
            onChange={(e) => setLocalTarget(e.target.value)}
            onBlur={() => {
              setEditing(false)
              save(localTarget)
            }}
            onKeyDown={handleKeyDown}
            autoFocus
            rows={1}
            className="w-full resize-none bg-transparent text-sm leading-relaxed focus:outline-none"
            placeholder="Enter translation..."
          />
        ) : (
          <div
            className="min-h-[1.5rem] cursor-text text-sm leading-relaxed"
            onClick={() => { setEditing(true); onActivate() }}
          >
            {localTarget ? (
              highlight(localTarget)
            ) : (
              <span className="text-muted-foreground/50">Click to translate...</span>
            )}
          </div>
        )}
      </td>

      {/* Confirm button */}
      <td className="w-16 px-2 py-2 align-top">
        {!isLocked && segment.status !== 'confirmed' && localTarget.trim() && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              save(localTarget, true)
            }}
            title="Confirm (Ctrl+Enter)"
            className="hidden rounded px-1.5 py-0.5 text-xs font-medium text-green-600 hover:bg-green-50 dark:hover:bg-green-950/40 group-hover:block"
          >
            ✓
          </button>
        )}
        {segment.status === 'confirmed' && (
          <span className="text-xs text-green-600">✓</span>
        )}
      </td>
    </tr>
  )
}
