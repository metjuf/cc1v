import { useState } from 'react'
import { ProjectMember } from '@/types'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/lib/auth'

interface Props {
  projectId: string
  members: ProjectMember[]
  onUpdate: () => void
}

export function MemberList({ projectId, members, onUpdate }: Props) {
  const { user } = useAuth()
  const [newUserId, setNewUserId] = useState('')
  const [role, setRole] = useState<'translator' | 'reviewer'>('translator')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const currentMember = members.find((m) => m.user_id === user?.id)
  const isOwner = currentMember?.role === 'owner'

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    if (!newUserId.trim()) return
    setError('')
    setLoading(true)
    try {
      await apiFetch(`/projects/${projectId}/members`, {
        method: 'POST',
        body: JSON.stringify({ user_id: newUserId.trim(), role }),
      })
      setNewUserId('')
      onUpdate()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error')
    } finally {
      setLoading(false)
    }
  }

  async function handleRemove(memberId: string) {
    if (!confirm('Remove this member from the project?')) return
    try {
      await apiFetch(`/projects/${projectId}/members/${memberId}`, { method: 'DELETE' })
      onUpdate()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error')
    }
  }

  const roleLabel = (r: string) =>
    r === 'owner' ? 'Owner' : r === 'reviewer' ? 'Reviewer' : 'Translator'

  return (
    <div className="space-y-3">
      <h3 className="font-medium">Project members</h3>
      <ul className="divide-y rounded-md border">
        {members.map((m) => (
          <li key={m.user_id} className="flex items-center justify-between px-3 py-2">
            <div>
              <span className="text-sm font-mono text-muted-foreground">{m.user_id.slice(0, 8)}…</span>
              <span className="ml-2 text-xs text-muted-foreground">({roleLabel(m.role)})</span>
            </div>
            {isOwner && m.user_id !== user?.id && (
              <button
                onClick={() => handleRemove(m.user_id)}
                className="text-xs text-destructive hover:underline"
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      {isOwner && (
        <form onSubmit={handleInvite} className="flex gap-2">
          <input
            type="text"
            value={newUserId}
            onChange={(e) => setNewUserId(e.target.value)}
            placeholder="User ID (UUID)"
            className="flex-1 rounded-md border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'translator' | 'reviewer')}
            className="rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none"
          >
            <option value="translator">Translator</option>
            <option value="reviewer">Reviewer</option>
          </select>
          <button
            type="submit"
            disabled={loading}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            Add
          </button>
        </form>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
