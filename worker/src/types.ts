export interface Env {
  DB: D1Database
  R2: R2Bucket
  SUPABASE_URL: string
  ALLOWED_ORIGIN?: string
}

export type AppContext = {
  Bindings: Env
  Variables: {
    userId: string
  }
}
