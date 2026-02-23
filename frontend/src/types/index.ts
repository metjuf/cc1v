export interface Project {
  id: string
  name: string
  description: string | null
  source_language: string
  target_language: string
  owner_id: string
  created_at: string
  updated_at: string
  role?: string
  job_count?: number
  completed_job_count?: number
}

export interface ProjectMember {
  user_id: string
  role: 'owner' | 'translator' | 'reviewer'
}

export interface Job {
  id: string
  project_id: string
  file_name: string
  file_format: 'xliff' | 'mxliff'
  r2_key: string
  status: 'new' | 'in_progress' | 'completed'
  segment_count: number
  translated_count: number
  created_at: string
  updated_at: string
}

export interface Segment {
  id: string
  job_id: string
  segment_index: number
  source_text: string
  target_text: string | null
  status: 'untranslated' | 'draft' | 'confirmed' | 'locked'
  xliff_id: string | null
  metadata: string | null
  created_at: string
  updated_at: string
}

export interface SegmentsResponse {
  segments: Segment[]
  total: number
  page: number
  limit: number
}
