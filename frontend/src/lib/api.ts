import { supabase } from './supabase'

const API_URL = (import.meta.env.VITE_API_URL as string) ?? 'http://localhost:8787'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

async function getToken(): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new ApiError(401, 'Not authenticated')
  return session.access_token
}

export async function authFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const token = await getToken()
  const headers = new Headers(options.headers)
  headers.set('Authorization', `Bearer ${token}`)

  // Don't set Content-Type for FormData (browser handles boundary)
  if (!(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(`${API_URL}${path}`, { ...options, headers })

  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const data = await res.json() as { error?: string }
      message = data.error ?? message
    } catch {
      // ignore
    }
    throw new ApiError(res.status, message)
  }

  return res
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await authFetch(path, options)
  return res.json() as Promise<T>
}

export async function downloadJob(jobId: string, fileName: string, confirmedOnly: boolean): Promise<void> {
  const res = await authFetch(`/jobs/${jobId}/export?confirmed_only=${confirmedOnly}`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
