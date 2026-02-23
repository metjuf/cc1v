import { Segment } from '@/types'

type StatusFilter = 'all' | 'untranslated' | 'draft' | 'confirmed' | 'locked'

interface Props {
  filter: StatusFilter
  onFilterChange: (f: StatusFilter) => void
  total: number
  visible: number
  segments: Segment[]
}

export function FilterBar({ filter, onFilterChange, total, visible, segments }: Props) {
  const counts: Record<StatusFilter, number> = {
    all: total,
    untranslated: segments.filter((s) => s.status === 'untranslated').length,
    draft: segments.filter((s) => s.status === 'draft').length,
    confirmed: segments.filter((s) => s.status === 'confirmed').length,
    locked: segments.filter((s) => s.status === 'locked').length,
  }

  const filters: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'untranslated', label: 'Untranslated' },
    { key: 'draft', label: 'Draft' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'locked', label: 'Locked' },
  ]

  return (
    <div className="flex items-center gap-1 flex-wrap">
      {filters.map(({ key, label }) => (
        <button
          key={key}
          onClick={() => onFilterChange(key)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition ${
            filter === key
              ? 'bg-primary text-primary-foreground'
              : 'border bg-background hover:bg-muted'
          }`}
        >
          {label} ({counts[key]})
        </button>
      ))}
      {filter !== 'all' && (
        <span className="ml-2 text-xs text-muted-foreground">
          Showing: {visible} / {total}
        </span>
      )}
    </div>
  )
}
