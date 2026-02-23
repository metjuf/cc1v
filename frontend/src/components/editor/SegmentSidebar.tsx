import { Segment } from '@/types'

const STATUS_CONFIG: Record<Segment['status'], { label: string; cls: string }> = {
  untranslated: { label: 'Untranslated', cls: 'bg-muted text-muted-foreground' },
  draft: { label: 'Draft', cls: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-400' },
  confirmed: { label: 'Confirmed', cls: 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-400' },
  locked: { label: 'Locked', cls: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400' },
}

export function SegmentSidebar({ segment }: { segment: Segment | null }) {
  if (!segment) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <span className="text-3xl text-muted-foreground/30">↗</span>
        <p className="text-sm text-muted-foreground">Select a segment to view details</p>
      </div>
    )
  }

  const srcLen = segment.source_text.length
  const tgtLen = (segment.target_text ?? '').length
  const ratio = srcLen > 0 ? Math.round((tgtLen / srcLen) * 100) : 0
  const { label, cls } = STATUS_CONFIG[segment.status]

  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Segment #{segment.segment_index + 1}
        </span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
          {label}
        </span>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Source</p>
        <div className="rounded-lg bg-muted/50 p-3 text-sm leading-relaxed">{segment.source_text}</div>
        <p className="mt-1 text-right text-xs text-muted-foreground">{srcLen} chars</p>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target</p>
        {segment.target_text ? (
          <>
            <div className="rounded-lg bg-muted/50 p-3 text-sm leading-relaxed">{segment.target_text}</div>
            <p className="mt-1 text-right text-xs text-muted-foreground">
              {tgtLen} chars · {ratio}% of source
            </p>
          </>
        ) : (
          <p className="text-sm italic text-muted-foreground/50">Not translated yet</p>
        )}
      </div>

      {segment.xliff_id && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">XLIFF ID</p>
          <p className="rounded bg-muted/50 px-2 py-1 font-mono text-xs text-muted-foreground">
            {segment.xliff_id}
          </p>
        </div>
      )}
    </div>
  )
}
